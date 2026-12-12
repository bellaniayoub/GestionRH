# Start both the Python FastAPI backend (port 8000) and the React Vite frontend (port 5173)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

$backendProc = Start-Process -FilePath "$root\backend\.venv\Scripts\python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--reload" `
  -WorkingDirectory "$root\backend" `
  -PassThru

Write-Host "Backend API started on http://127.0.0.1:8000 (PID $($backendProc.Id))" -ForegroundColor Green
Write-Host "Starting React frontend on http://localhost:5173 ..." -ForegroundColor Cyan

try {
  Push-Location "$root\gestion-rh"
  npm run dev
} finally {
  Pop-Location
  if ($backendProc -and !$backendProc.HasExited) {
    Stop-Process -Id $backendProc.Id -Force
    Write-Host "Backend API stopped." -ForegroundColor Yellow
  }
}
