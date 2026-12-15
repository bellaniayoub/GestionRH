from sqlalchemy import inspect, text
from .database import engine

DEFAULT_COMPANY_ID = "CMP001"
DEFAULT_COMPANY_NAME = "Administration Principale"

TENANT_TABLES = (
    "users",
    "sites",
    "employees",
    "pointages",
    "planning_entries",
    "conges",
    "contrats",
    "remises",
    "rapports",
)


def run_schema_migrations() -> None:
    """Safely upgrade existing single-tenant tables to multi-tenant company isolation."""
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    if not existing_tables:
        return

    dialect = engine.dialect.name

    with engine.begin() as conn:
        if "companies" not in existing_tables:
            conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS companies (
                        id VARCHAR(64) PRIMARY KEY,
                        name VARCHAR(255) NOT NULL,
                        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    )
                    """
                )
            )

        existing_default = conn.execute(
            text("SELECT id FROM companies WHERE id = :id"),
            {"id": DEFAULT_COMPANY_ID},
        ).fetchone()
        if not existing_default:
            conn.execute(
                text(
                    "INSERT INTO companies (id, name) VALUES (:id, :name)"
                ),
                {"id": DEFAULT_COMPANY_ID, "name": DEFAULT_COMPANY_NAME},
            )

        if "users" in existing_tables:
            user_cols = {col["name"] for col in inspector.get_columns("users")}
            if "is_admin" not in user_cols:
                default_bool = "FALSE" if dialect == "postgresql" else "0"
                conn.execute(
                    text(
                        f"ALTER TABLE users ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT {default_bool}"
                    )
                )
                true_val = "TRUE" if dialect == "postgresql" else "1"
                conn.execute(
                    text(
                        f"UPDATE users SET is_admin = {true_val} WHERE LOWER(username) = 'admin'"
                    )
                )

        for table in TENANT_TABLES:
            if table not in existing_tables:
                continue
            cols = {col["name"] for col in inspector.get_columns(table)}
            if "company_id" not in cols:
                conn.execute(
                    text(
                        f"ALTER TABLE {table} ADD COLUMN company_id VARCHAR(64)"
                    )
                )
                conn.execute(
                    text(
                        f"UPDATE {table} SET company_id = :cid WHERE company_id IS NULL"
                    ),
                    {"cid": DEFAULT_COMPANY_ID},
                )
                if dialect == "postgresql":
                    conn.execute(
                        text(
                            f"ALTER TABLE {table} ALTER COLUMN company_id SET NOT NULL"
                        )
                    )
                conn.execute(
                    text(
                        f"CREATE INDEX IF NOT EXISTS ix_{table}_company_id ON {table} (company_id)"
                    )
                )

        if "employees" in existing_tables:
            emp_cols = {col["name"] for col in inspector.get_columns("employees")}
            if "date_fin_contrat" not in emp_cols:
                conn.execute(
                    text(
                        "ALTER TABLE employees ADD COLUMN date_fin_contrat VARCHAR(20) NOT NULL DEFAULT ''"
                    )
                )

        if "sites" in existing_tables and dialect == "postgresql":
            # Replace global sites_name_key unique constraint with per-company constraint
            conn.execute(
                text("ALTER TABLE sites DROP CONSTRAINT IF EXISTS sites_name_key")
            )
            conn.execute(
                text("DROP INDEX IF EXISTS ix_sites_name")
            )
            conn.execute(
                text("CREATE INDEX IF NOT EXISTS ix_sites_name ON sites (name)")
            )
            has_uq = conn.execute(
                text(
                    """
                    SELECT 1 FROM pg_constraint
                    WHERE conname = 'uq_site_company_name'
                    """
                )
            ).fetchone()
            if not has_uq:
                conn.execute(
                    text(
                        "ALTER TABLE sites ADD CONSTRAINT uq_site_company_name UNIQUE (company_id, name)"
                    )
                )
