$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath '.env.local')) {
    Copy-Item -LiteralPath '.env.example' -Destination '.env.local'
    Write-Host 'Created .env.local. Add your Groq key there privately, then restart to enable chat.'
}
Push-Location -LiteralPath 'frontend'
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
} finally { Pop-Location }
& '.\.venv\Scripts\python.exe' -m uvicorn server:app --host 127.0.0.1 --port 8000
