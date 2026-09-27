param([string]$ProjectId = 'cvo-2-9e72a')
$ErrorActionPreference = 'Stop'

# Tests inline source with synthetic requests; does not publish rules or write documents.
$token = gcloud auth print-access-token 2>$null
if ($LASTEXITCODE -ne 0) { throw 'Google Cloud authentication is required.' }
$headers = @{ Authorization = "Bearer $token"; 'x-goog-user-project' = $ProjectId }
$source = Get-Content -Raw (Join-Path $PSScriptRoot '../firestore.rules')
$user = @{ uid = 'regression-user'; token = @{ email = 'user@example.com'; email_verified = $true } }
$admin = @{ uid = 'regression-admin'; token = @{ admin = $true; email = 'admin@example.com'; email_verified = $true } }
$cases = [System.Collections.Generic.List[object]]::new()
$labels = [System.Collections.Generic.List[string]]::new()
function Add-Case($Label, $Expected, $Method, $Path, $Auth, $Before, $After) {
    $case = @{
        expectation = $Expected
        request = @{
            method = $Method; path = "/databases/(default)/documents/$Path"; auth = $Auth
            resource = @{ data = $After }
        }
        resource = @{ data = $Before }
    }
    $cases.Add($case)
    $labels.Add($Label)
}
$profile = @{ role = 'user'; active = $true; isPremium = $false; firstName = 'Example' }
Add-Case 'Normal signup' 'ALLOW' 'create' 'users/regression-user' $user @{} $profile
Add-Case 'Normal profile edit' 'ALLOW' 'update' 'users/regression-user' $user $profile ($profile + @{ phone = '123' })
foreach ($field in @('uid', 'id', 'email', 'role', 'active', 'isPremium', 'premiumExpiry', 'points', 'toolUsage', 'stripeCustomerId')) {
    $changed = $profile.Clone()
    $changed[$field] = 'tampered'
    Add-Case "Reject protected update: $field" 'DENY' 'update' 'users/regression-user' $user $profile $changed
    Add-Case "Reject protected create: $field" 'DENY' 'create' 'users/regression-user' $user @{} $changed
}
Add-Case 'Admin can suspend' 'ALLOW' 'update' 'users/regression-user' $admin $profile @{ active = $false }
Add-Case 'Reject client email queue' 'DENY' 'create' 'mail/test' $user @{} @{ metadata = @{ userId = 'regression-user' }; to = @('user@example.com') }
Add-Case 'Reject client quota write' 'DENY' 'create' 'server_tool_usage/regression-user/tools/cvOptimizer' $user @{} @{ count = 0 }
Add-Case 'Reject client welcome reset' 'DENY' 'delete' 'server_notification_deliveries/regression-user/events/welcome' $user @{} @{}
Add-Case 'Public settings readable' 'ALLOW' 'get' 'site_config/premium_settings' $null @{} @{}
Add-Case 'Private SMTP settings hidden' 'DENY' 'get' 'site_config/email_delivery' $null @{} @{}
foreach ($collection in @('server_marketing', 'server_marketing_tokens', 'server_marketing_outbox', 'server_marketing_suppressions', 'server_marketing_limits')) {
    foreach ($actor in @($user, $admin)) {
        Add-Case "Reject client consent write: $collection" 'DENY' 'create' "$collection/test" $actor @{} @{ status = 'active' }
        Add-Case "Reject client consent read: $collection" 'DENY' 'get' "$collection/test" $actor @{} @{}
        Add-Case "Reject client history edit: $collection" 'DENY' 'update' "$collection/test/audit/event" $actor @{ status = 'pending' } @{ status = 'active' }
    }
}
$body = @{ source = @{ files = @(@{ name = 'firestore.rules'; content = $source }) }; testSuite = @{ testCases = $cases.ToArray() } } | ConvertTo-Json -Depth 30
$result = Invoke-RestMethod -Method Post -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 60 -Uri "https://firebaserules.googleapis.com/v1/projects/${ProjectId}:test"
if ($result.issues) { $result.issues | ConvertTo-Json -Depth 8 }
$failed = 0
for ($i = 0; $i -lt $cases.Count; $i++) {
    $test = $result.testResults[$i]
    Write-Output "$($test.state): $($labels[$i])"
    if ($test.state -ne 'SUCCESS') {
        $failed++
        $test | ConvertTo-Json -Depth 12
    }
}
if ($failed -or @($result.issues | Where-Object { $_.severity -eq 'ERROR' }).Count) { throw 'Firestore rules tests failed.' }
