$homeFile = "D:\Projects\KhelPop\components\Home.tsx"
$content = Get-Content $homeFile -Raw
if ($content -match "akgec-campus-ride") { Write-Host "Card pehle se hai"; exit }
$card = @'
      <article className="card">
        <Link href="/games/akgec-campus-ride" onClick={goLandscapeFromTap}>
          <div className="thumb">
            <img src="/art/akgec-campus-ride.jpg" alt="AKGEC Campus Ride" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center" }} />
            <span className="badge3d badge-new">NEW</span>
          </div>
          <div className="caption">
            <div>
              <h3>AKGEC Campus Ride</h3>
              <span>Explore</span>
            </div>
            <span className="round">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </Link>
        <button className="round like" aria-pressed={favorites.includes("akgec-campus-ride" as never)}
          aria-label="Add to favorites: AKGEC Campus Ride" onClick={() => toggle("akgec-campus-ride" as never)}>
          <Heart fill={favorites.includes("akgec-campus-ride" as never) ? "#ff668f" : "none"} />
        </button>
      </article>
'@
$marker = 'aria-label="Add to favorites: Mountain Rush 3D"'
$idx = $content.IndexOf($marker)
if ($idx -lt 0) { Write-Host "Mountain Rush card nahi mila, card nahi laga"; exit 1 }
$end = $content.IndexOf("</article>", $idx) + "</article>".Length
$content = $content.Substring(0, $end) + "`n" + $card + $content.Substring($end)
Set-Content $homeFile $content -Encoding UTF8
Write-Host "AKGEC Campus Ride card lag gaya"
