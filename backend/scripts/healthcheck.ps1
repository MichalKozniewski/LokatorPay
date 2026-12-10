param(
    [string]$HealthUrl = "http://127.0.0.1:8000/health",
    [int]$TimeoutSec = 5
)

try {
    $response = Invoke-RestMethod -Uri $HealthUrl -Method Get -TimeoutSec $TimeoutSec
    if ($response.status -ne "ok") {
        throw "Nieoczekiwany status odpowiedzi: $($response | ConvertTo-Json -Compress)"
    }
    Write-Host "[$(Get-Date -Format 'u')] OK: $HealthUrl -> $($response.status)"
    exit 0
}
catch {
    Write-Error "[$(Get-Date -Format 'u')] ALERT: Monitoring /health nie powiódł się: $_"
    exit 1
}