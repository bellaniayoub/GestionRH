import { useState, type FormEvent } from "react";
import { api, setStoredToken } from "./api";
import type { AuthUser } from "./types";

type Props = {
  onSuccess: (user: AuthUser) => void;
};

export default function Login({ onSuccess }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError("Veuillez saisir votre identifiant et votre mot de passe.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.login(username.trim(), password);
      setStoredToken(response.accessToken);
      onSuccess(response.user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Échec de l'authentification."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-logo">RH</div>
          <div>
            <h1>
              RH<span>Manager</span>
            </h1>
            <p>Connexion à l'espace de gestion des ressources humaines</p>
          </div>
        </div>

        {error && <div className="auth-error">{error}</div>}

        <form className="auth-form" onSubmit={(e) => void handleSubmit(e)}>
          <label>
            Nom d'utilisateur
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ex : admin"
              required
            />
          </label>

          <label>
            Mot de passe
            <div className="password-field">
              <input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? "Masquer" : "Afficher"}
              </button>
            </div>
          </label>

          <button
            type="submit"
            className="primary-button auth-submit"
            disabled={submitting}
          >
            {submitting ? "Connexion..." : "Se connecter"}
          </button>
        </form>

        <div className="auth-hint">
          Compte administrateur par défaut : <strong>admin</strong> /{" "}
          <strong>admin123</strong>
        </div>
      </div>
    </div>
  );
}
