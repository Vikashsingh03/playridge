$file = "D:\Projects\KhelPop\components\Arcade.tsx"
$content = Get-Content $file -Raw
if ($content -match 'bare.*akgec-campus-ride') { Write-Host "Navbar fix pehle se hai"; exit }
$old = 'const bare = path === "/games/mountain-rush";'
$new = 'const bare = path === "/games/mountain-rush" || path === "/games/akgec-campus-ride";'
if (-not $content.Contains($old)) { Write-Host "Bare wali line nahi mili"; exit 1 }
$content = $content.Replace($old, $new)
Set-Content $file $content -Encoding UTF8
Write-Host "Navbar fix lag gaya"
