@echo off
setlocal
set "YM_SETUP=%~f0"
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; $s=[IO.File]::ReadAllText($env:YM_SETUP); & ([scriptblock]::Create($s.Substring($s.IndexOf('# '+'POWERSHELL-START'))))"
set "YM_RESULT=%ERRORLEVEL%"
if not "%YM_SIGN_TEST%"=="1" pause
exit /b %YM_RESULT%
# POWERSHELL-START
$ErrorActionPreference='Stop'
$repo='FessPro2/ym-liberty-android'
$branch='feature/android-auto'
$secret='YM_SIGNING_BUNDLE'
$dir=Join-Path $env:USERPROFILE 'YM-Liberty-Signing'
$test=$env:YM_SIGN_TEST -eq '1'
function New-LibertyBundle([string]$folder,[string]$password) {
    $file=Join-Path $folder 'Liberty.pfx'
    if (!(Test-Path -LiteralPath $file)) {
        [IO.Directory]::CreateDirectory($folder) | Out-Null
        $secure=ConvertTo-SecureString $password -AsPlainText -Force
        $cert=New-SelfSignedCertificate -Type Custom -Subject 'CN=YM Liberty Android' -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -KeyUsage DigitalSignature -KeyExportPolicy Exportable -CertStoreLocation 'Cert:\CurrentUser\My' -NotAfter (Get-Date).AddYears(40)
        try {
            Export-PfxCertificate -Cert $cert -FilePath $file -Password $secure -ChainOption EndEntityCertOnly -CryptoAlgorithmOption AES256_SHA256 -NoClobber | Out-Null
        } finally {
            Remove-Item -LiteralPath ('Cert:\CurrentUser\My\'+$cert.Thumbprint) -DeleteKey
        }
    }
    $bytes=[IO.File]::ReadAllBytes($file)
    $check=[System.Security.Cryptography.X509Certificates.X509Certificate2]::new($bytes,$password,[System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet)
    try {
        if (!$check.HasPrivateKey) { throw 'В файле отсутствует закрытый ключ.' }
        Write-Host "Сертификат: $($check.Thumbprint)"
    } finally { $check.Dispose() }
    return $password+':'+[Convert]::ToBase64String($bytes)
}
if ($test) {
    $dir=Join-Path $env:RUNNER_TEMP 'test-signing'
    $env:TEST_PASS=[guid]::NewGuid().ToString('N')
    $first=New-LibertyBundle $dir $env:TEST_PASS
    if ($first -cne (New-LibertyBundle $dir $env:TEST_PASS)) { throw 'Different keys' }
    & keytool -list -keystore (Join-Path $dir 'Liberty.pfx') -storetype PKCS12 -storepass:env TEST_PASS
    if ($LASTEXITCODE) {throw 'Cannot read PFX'}
    return
}
Write-Host 'YM Liberty — настройка подписи APK' -ForegroundColor Cyan
Write-Host "Репозиторий: $repo"
if (!(Get-Command gh.exe -ErrorAction SilentlyContinue)) {
    if (!(Get-Command winget.exe -ErrorAction SilentlyContinue)) {throw 'Установите GitHub CLI с https://cli.github.com/ и запустите файл ещё раз.'}
    if ((Read-Host 'Установить GitHub CLI с помощью WinGet? [Y/N]') -ne 'Y') {return}
    winget.exe install --id GitHub.cli --exact --source winget
    $env:Path += ';'+(Join-Path $env:ProgramFiles 'GitHub CLI')
    if (!(Get-Command gh.exe -ErrorAction SilentlyContinue)) {throw 'После установки запустите файл ещё раз.'}
}
$env:GH_HOST='github.com'
if (!$env:GH_TOKEN -and !$env:GITHUB_TOKEN) {
    gh.exe auth status --hostname github.com
    if ($LASTEXITCODE) {
        gh.exe auth login --hostname github.com --git-protocol https --web --skip-ssh-key
        if ($LASTEXITCODE) {throw 'Не удалось войти в GitHub.'}
    }
}
$user=gh.exe api user --jq '.login'
if ($LASTEXITCODE -or $user -ne 'FessPro2') {throw 'Войдите под аккаунтом FessPro2 через gh auth switch или gh auth login.'}
$names=gh.exe secret list --repo $repo --json name --jq '.[].name'
if ($LASTEXITCODE) {throw 'Нет доступа к GitHub Actions Secrets.'}
if (@($names) -contains 'YM_KEYSTORE_BASE64') {throw 'Уже настроен другой ключ. Он сохранён без изменений.'}
$runs=gh.exe run list --repo $repo --branch $branch --limit 30 --json databaseId,status,workflowName,headSha
if ($LASTEXITCODE) {throw 'Не удалось прочитать список сборок.'}
$run=($runs | ConvertFrom-Json) | Where-Object { $_.workflowName -eq 'Build Android APK' } | Select-Object -First 1
if (!$run.databaseId) {throw 'Сборка не найдена. Проверьте раздел Actions.'}
$head=gh.exe api "repos/$repo/commits/feature%2Fandroid-auto" --jq '.sha'
if ($LASTEXITCODE -or $run.headSha -ne $head) {throw 'Ожидайте запуска сборки для последнего коммита и повторите.'}
if (@($names) -notcontains $secret) {
    Write-Host "Резервная копия: $dir\Liberty.pfx"
    Write-Host 'Сохраните файл и пароль отдельно. Не передавайте их другим людям.'
    $existing=Test-Path -LiteralPath (Join-Path $dir 'Liberty.pfx')
    if ($existing) {Write-Host 'Найден файл ключа. Введите его пароль.'}
    else {Write-Host 'Придумайте отдельный пароль от 16 символов. Используйте латинские буквы и цифры.'}
    $pw=[Net.NetworkCredential]::new('',(Read-Host 'Пароль ключа' -AsSecureString)).Password
    if ($pw -cnotmatch '^[a-zA-Z0-9]{16,100}$') {throw 'Допустимы 16–100 латинских букв и цифр.'}
    if (!$existing -and $pw -cne ([Net.NetworkCredential]::new('',(Read-Host 'Повторите пароль' -AsSecureString))).Password) {throw 'Пароли не совпали.'}
    $bundle=New-LibertyBundle $dir $pw
    $bundle | gh.exe secret set $secret --repo $repo
    if ($LASTEXITCODE) {throw 'Не удалось загрузить секрет. Файл ключа сохранён. Запустите настройку снова.'}
    $bundle=$null
    $pw=$null
    Write-Host 'Ключ сохранён в GitHub Secrets.' -ForegroundColor Green
} else {Write-Host 'Постоянный ключ уже настроен. Он останется прежним.'}
$id=$run.databaseId
$url="https://github.com/$repo/actions/runs/$id"
Write-Host $url
if ($run.status -ne 'completed') {
    Write-Host 'Дождитесь окончания сборки. Если нет APK, запустите этот файл ещё раз.'
} else {
    gh.exe run rerun $id --repo $repo
    if ($LASTEXITCODE) {throw 'Ключ сохранён. Запустите Re-run all jobs в GitHub Actions.'}
    Write-Host 'Сборка запущена. После успешной проверки скачайте ZIP в разделе Artifacts.'
}
Start-Process $url
