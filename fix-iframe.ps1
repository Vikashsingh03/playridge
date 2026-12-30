$file = "D:\Projects\KhelPop\next.config.ts"
$content = Get-Content $file -Raw
if ($content -match "akgec-campus-ride") { Write-Host "Fix pehle se hai"; exit }
$entry = @'
      {
        source: "/akgec-campus-ride/:path*",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
'@
$marker = 'source: "/mountain-rush/:path*"'
$idx = $content.IndexOf($marker)
if ($idx -lt 0) { Write-Host "Mountain Rush header nahi mila"; exit 1 }
$end = $content.IndexOf("},", $idx) + 2
$content = $content.Substring(0, $end) + "`n" + $entry + $content.Substring($end)
Set-Content $file $content -Encoding UTF8
Write-Host "AKGEC iframe fix lag gaya"
