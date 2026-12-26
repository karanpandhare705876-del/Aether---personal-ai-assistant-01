# AETHER Laptop Agent Installer for Windows (PowerShell)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== Installing AETHER Laptop Agent dependencies ==="
npm install
node setup.mjs --install-browsers

Write-Host ""
Write-Host "Setup complete! To pair with your AETHER app:"
Write-Host '  node aether-laptop-agent.mjs --server https://YOUR-AETHER-URL --pair XXXX-YYYY --name "My Windows PC"'
Write-Host ""
Write-Host "To run diagnostics anytime:"
Write-Host "  node aether-laptop-agent.mjs --doctor"
