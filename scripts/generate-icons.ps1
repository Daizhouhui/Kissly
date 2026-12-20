# Generate the Kissly app icon set (Windows, no third-party deps).
#
# Mark (design option J): white rounded speech bubble on a cyan-to-blue
# gradient, with a play triangle and two subtitle bars punched out of the
# bubble so the gradient shows through.
#
# Geometry is authored in a 1024x1024 design space and rendered with 4x
# supersampling. The adaptive foreground/background layers reuse the exact
# same design scaled so the launcher's visible 72dp viewport matches icon.png
# one-to-one — that is what keeps the home-screen icon and the About-page
# icon looking identical.
#
# Run from repo root:  pwsh scripts/generate-icons.ps1

param(
    [string]$OutDir = (Join-Path (Split-Path -Parent $PSScriptRoot) 'assets\images')
)

Add-Type -AssemblyName System.Drawing

$White = [System.Drawing.Color]::White
$SS = 4

# Gradient stops sampled from the approved option J reference.
$GradStart = [System.Drawing.ColorTranslator]::FromHtml('#3DC2DF')
$GradMid = [System.Drawing.ColorTranslator]::FromHtml('#2698D8')
$GradEnd = [System.Drawing.ColorTranslator]::FromHtml('#2A4EE5')

# --- geometry (1024 design space) ------------------------------------------
$Bubble = @{ X = 175.0; Y = 196.0; W = 674.0; H = 531.0; R = 160.0 }
$Tail = @(
    (New-Object System.Drawing.PointF(350, 700)),
    (New-Object System.Drawing.PointF(351, 806)),
    (New-Object System.Drawing.PointF(370, 842)),
    (New-Object System.Drawing.PointF(527, 700))
)
$Tri = @(
    (New-Object System.Drawing.PointF(448, 292)),
    (New-Object System.Drawing.PointF(448, 478)),
    (New-Object System.Drawing.PointF(596, 385))
)
$Bar1 = @{ X = 295.0; Y = 527.0; W = 434.0; H = 40.0; R = 20.0 }
$Bar2 = @{ X = 295.0; Y = 598.0; W = 314.0; H = 40.0; R = 20.0 }

$CenterX = 512.0
$CenterY = 512.0

function Get-SignedArea {
    param([System.Drawing.PointF[]]$Points)

    $sum = 0.0
    for ($i = 0; $i -lt $Points.Length; $i++) {
        $a = $Points[$i]
        $b = $Points[($i + 1) % $Points.Length]
        $sum += ($a.X * $b.Y) - ($b.X * $a.Y)
    }
    return $sum / 2.0
}

# Screen space is y-down, so a positive shoelace area is clockwise.
function Set-Winding {
    param([System.Drawing.PointF[]]$Points, [bool]$Clockwise)

    $pts = [System.Drawing.PointF[]]$Points.Clone()
    $isClockwise = (Get-SignedArea $pts) -gt 0
    if ($isClockwise -ne $Clockwise) { [array]::Reverse($pts) }
    return , $pts
}

function Add-RoundedRect {
    param($Path, [double]$X, [double]$Y, [double]$W, [double]$H, [double]$R, [bool]$Clockwise = $true)

    $d = $R * 2
    $sweep = if ($Clockwise) { 90 } else { -90 }

    if ($Clockwise) {
        $Path.AddArc([float]$X, [float]$Y, [float]$d, [float]$d, 180, $sweep)
        $Path.AddArc([float]($X + $W - $d), [float]$Y, [float]$d, [float]$d, 270, $sweep)
        $Path.AddArc([float]($X + $W - $d), [float]($Y + $H - $d), [float]$d, [float]$d, 0, $sweep)
        $Path.AddArc([float]$X, [float]($Y + $H - $d), [float]$d, [float]$d, 90, $sweep)
    } else {
        $Path.AddArc([float]$X, [float]($Y + $H - $d), [float]$d, [float]$d, 180, $sweep)
        $Path.AddArc([float]($X + $W - $d), [float]($Y + $H - $d), [float]$d, [float]$d, 90, $sweep)
        $Path.AddArc([float]($X + $W - $d), [float]$Y, [float]$d, [float]$d, 0, $sweep)
        $Path.AddArc([float]$X, [float]$Y, [float]$d, [float]$d, 270, $sweep)
    }

    $Path.CloseFigure()
}

function New-RoundedPolygonPath {
    param([System.Drawing.PointF[]]$Points, [double]$Radius)

    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $n = $Points.Length
    $pIn = New-Object 'System.Drawing.PointF[]' $n
    $pOut = New-Object 'System.Drawing.PointF[]' $n

    for ($i = 0; $i -lt $n; $i++) {
        $v = $Points[$i]
        $prev = $Points[($i - 1 + $n) % $n]
        $next = $Points[($i + 1) % $n]

        $lenPrev = [Math]::Sqrt(([Math]::Pow($prev.X - $v.X, 2)) + ([Math]::Pow($prev.Y - $v.Y, 2)))
        $lenNext = [Math]::Sqrt(([Math]::Pow($next.X - $v.X, 2)) + ([Math]::Pow($next.Y - $v.Y, 2)))
        $r = [Math]::Min($Radius, [Math]::Min($lenPrev, $lenNext) / 2.0)

        $pIn[$i] = New-Object System.Drawing.PointF(
            [float]($v.X + ($prev.X - $v.X) / $lenPrev * $r),
            [float]($v.Y + ($prev.Y - $v.Y) / $lenPrev * $r)
        )
        $pOut[$i] = New-Object System.Drawing.PointF(
            [float]($v.X + ($next.X - $v.X) / $lenNext * $r),
            [float]($v.Y + ($next.Y - $v.Y) / $lenNext * $r)
        )
    }

    $path.StartFigure()
    for ($i = 0; $i -lt $n; $i++) {
        $v = $Points[$i]
        $a = $pIn[$i]
        $b = $pOut[$i]
        $c1 = New-Object System.Drawing.PointF(
            [float]($a.X + 2.0 / 3.0 * ($v.X - $a.X)),
            [float]($a.Y + 2.0 / 3.0 * ($v.Y - $a.Y))
        )
        $c2 = New-Object System.Drawing.PointF(
            [float]($b.X + 2.0 / 3.0 * ($v.X - $b.X)),
            [float]($b.Y + 2.0 / 3.0 * ($v.Y - $b.Y))
        )
        $path.AddBezier($a, $c1, $c2, $b)
        $nextIn = $pIn[($i + 1) % $n]
        $path.AddLine($b, $nextIn)
    }
    $path.CloseFigure()

    return $path
}

function New-MarkPath {
    param([switch]$Simplified)

    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.FillMode = [System.Drawing.Drawing2D.FillMode]::Winding

    # Solid silhouette: bubble body (clockwise) unioned with the tail.
    Add-RoundedRect -Path $path -X $Bubble.X -Y $Bubble.Y -W $Bubble.W -H $Bubble.H -R $Bubble.R -Clockwise $true
    $tailPath = New-RoundedPolygonPath -Points (Set-Winding -Points $Tail -Clockwise $true) -Radius 16
    $path.AddPath($tailPath, $false)
    $tailPath.Dispose()

    # Punched-out glyph: counter-clockwise so Winding leaves it transparent.
    $triPath = New-RoundedPolygonPath -Points (Set-Winding -Points $Tri -Clockwise $false) -Radius 20
    $path.AddPath($triPath, $false)
    $triPath.Dispose()

    if (-not $Simplified) {
        Add-RoundedRect -Path $path -X $Bar1.X -Y $Bar1.Y -W $Bar1.W -H $Bar1.H -R $Bar1.R -Clockwise $false
        Add-RoundedRect -Path $path -X $Bar2.X -Y $Bar2.Y -W $Bar2.W -H $Bar2.H -R $Bar2.R -Clockwise $false
    }

    return $path
}

function New-GradientBrush {
    param($CanvasSize, [single[]]$Positions, [System.Drawing.Color[]]$Colors)

    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.PointF(0, 0)),
        (New-Object System.Drawing.PointF([float]$CanvasSize, [float]$CanvasSize)),
        $Colors[0],
        $Colors[$Colors.Length - 1]
    )
    $blend = New-Object System.Drawing.Drawing2D.ColorBlend($Colors.Length)
    $blend.Colors = $Colors
    $blend.Positions = $Positions
    $brush.InterpolationColors = $blend
    return $brush
}

# Full-bleed gradient for icon.png / favicon / splash tile.
function Draw-FullGradient {
    param($Graphics, [int]$CanvasSize)

    $brush = New-GradientBrush -CanvasSize $CanvasSize `
        -Positions ([single[]]@(0.0, 0.5, 1.0)) `
        -Colors ([System.Drawing.Color[]]@($GradStart, $GradMid, $GradEnd))
    $Graphics.FillRectangle($brush, 0, 0, $CanvasSize, $CanvasSize)
    $brush.Dispose()
}

# Adaptive background layer: the launcher shows only the central 72/108 of
# the layer, so the gradient is stretched over the whole layer with the
# visible slice mapped back to the design gradient (1/6 .. 5/6 along the
# diagonal); the outer margins extend the end colors for parallax.
function Draw-AdaptiveGradient {
    param($Graphics, [int]$CanvasSize)

    $brush = New-GradientBrush -CanvasSize $CanvasSize `
        -Positions ([single[]]@(0.0, 0.166667, 0.5, 0.833333, 1.0)) `
        -Colors ([System.Drawing.Color[]]@($GradStart, $GradStart, $GradMid, $GradEnd, $GradEnd))
    $Graphics.FillRectangle($brush, 0, 0, $CanvasSize, $CanvasSize)
    $brush.Dispose()
}

function New-Canvas {
    param([int]$Size, [bool]$Opaque)

    $format = if ($Opaque) {
        [System.Drawing.Imaging.PixelFormat]::Format24bppRgb
    } else {
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    }
    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, $format)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.Clear($(if ($Opaque) { [System.Drawing.Color]::White } else { [System.Drawing.Color]::Transparent }))
    return @($bmp, $g)
}

# Map design coords (0..1024) onto a canvas with the design centered at
# (canvasSize/2, canvasSize/2) and the given scale.
function Set-DesignTransform {
    param($Graphics, [double]$CanvasSize, [double]$Scale)

    $tx = $CanvasSize / 2.0 - $CenterX * $Scale
    $ty = $CanvasSize / 2.0 - $CenterY * $Scale
    $Graphics.TranslateTransform([float]$tx, [float]$ty)
    $Graphics.ScaleTransform([float]$Scale, [float]$Scale)
}

function Draw-Mark {
    param($Graphics, [switch]$Simplified)

    $brush = New-Object System.Drawing.SolidBrush($White)
    $path = New-MarkPath -Simplified:$Simplified
    $Graphics.FillPath($brush, $path)
    $path.Dispose()
    $brush.Dispose()
}

function New-Render {
    param(
        [int]$Size,
        [double]$Scale = 1.0,
        [switch]$Opaque,
        [ValidateSet('none', 'full', 'adaptive')]
        [string]$Gradient = 'none',
        [switch]$WithMark,
        [switch]$Simplified
    )

    $big = $Size * $SS
    $pair = New-Canvas -Size $big -Opaque $Opaque
    $bmp = $pair[0]
    $g = $pair[1]

    if ($Gradient -eq 'full') { Draw-FullGradient -Graphics $g -CanvasSize $big }
    if ($Gradient -eq 'adaptive') { Draw-AdaptiveGradient -Graphics $g -CanvasSize $big }

    if ($WithMark) {
        # $big is already Size * SS, so the design-to-pixel factor is
        # $big / 1024 (not just SS — smaller outputs use a smaller factor).
        Set-DesignTransform -Graphics $g -CanvasSize $big -Scale ($Scale * $big / 1024.0)
        Draw-Mark -Graphics $g -Simplified:$Simplified
    }

    $g.Dispose()

    if ($big -eq $Size) { return $bmp }

    $out = New-Object System.Drawing.Bitmap($Size, $Size, $bmp.PixelFormat)
    $og = [System.Drawing.Graphics]::FromImage($out)
    $og.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $og.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $og.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $og.Clear($(if ($Opaque) { $White } else { [System.Drawing.Color]::Transparent }))
    $og.DrawImage($bmp, 0, 0, $Size, $Size)
    $og.Dispose()
    $bmp.Dispose()

    return $out
}

function Save-Png {
    param($Bitmap, [string]$Name, [string]$Note = '')

    $target = Join-Path $OutDir $Name
    $Bitmap.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
    $Bitmap.Dispose()
    Write-Output ("  {0,-28} {1}" -f $Name, $Note)
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Write-Output "writing icon set to $OutDir"

# iOS / universal icon: opaque, no alpha channel (App Store rejects alpha).
Save-Png (New-Render -Size 1024 -Opaque -Gradient full -WithMark) 'icon.png' '1024 opaque, option J'

# Android adaptive icon layers. The launcher shows the central 72/108 of the
# layer, so artwork is scaled 72/108 = 2/3: the visible result is exactly
# icon.png, which keeps the desktop icon and the About-page icon identical.
$adaptiveScale = 72.0 / 108.0
Save-Png (New-Render -Size 1024 -Opaque -Gradient adaptive) 'android-icon-background.png' '1024 opaque gradient'
Save-Png (New-Render -Size 1024 -Scale $adaptiveScale -WithMark) 'android-icon-foreground.png' '1024 alpha, 72/108 viewport'
Save-Png (New-Render -Size 432 -Scale $adaptiveScale -WithMark) 'android-icon-monochrome.png' '432 alpha, themed'

# Splash: the full option-J tile at the previous visual footprint.
$splashSize = 512
$tile = 232
$tileIcon = New-Render -Size $tile -Opaque -Gradient full -WithMark
$splash = New-Object System.Drawing.Bitmap($splashSize, $splashSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$sg = [System.Drawing.Graphics]::FromImage($splash)
$sg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$sg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$sg.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
$sg.Clear([System.Drawing.Color]::Transparent)
$ox = ($splashSize - $tile) / 2
$clip = New-Object System.Drawing.Drawing2D.GraphicsPath
$clipRadius = $tile * 0.225
Add-RoundedRect -Path $clip -X $ox -Y $ox -W $tile -H $tile -R $clipRadius -Clockwise $true
$sg.SetClip($clip)
$sg.DrawImage($tileIcon, $ox, $ox, $tile, $tile)
$sg.ResetClip()
$clip.Dispose()
$sg.Dispose()
$tileIcon.Dispose()
Save-Png $splash 'splash-icon.png' '512 alpha, 232px tile'

# Favicon: simplified mark (no subtitle bars, they turn to mush at 48px).
Save-Png (New-Render -Size 48 -Scale 0.92 -Opaque -Gradient full -WithMark -Simplified) 'favicon.png' '48 opaque, triangle only'

Write-Output 'done'