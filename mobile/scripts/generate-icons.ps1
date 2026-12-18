# Generate the Kissly app icon set (Windows, no third-party deps).
#
# Mark: rounded speech bubble + play triangle + two subtitle bars, white paper
# background with the mark filled in the brand indigo (#5A6BEA).
# Geometry is authored in a 1024x1024 design space and rendered with 4x
# supersampling, so every output size shares exactly the same proportions.
#
# The silhouette is one Winding-filled path: bubble and tail wound clockwise
# (union, no XOR seams), glyph holes wound counter-clockwise (true cut-outs
# that keep their anti-aliasing).
#
# Run from mobile/:  pwsh scripts/generate-icons.ps1

param(
    [string]$OutDir = (Join-Path (Split-Path -Parent $PSScriptRoot) 'assets\images')
)

Add-Type -AssemblyName System.Drawing

$Brand = [System.Drawing.ColorTranslator]::FromHtml('#5A6BEA')
$White = [System.Drawing.Color]::White
$SS = 4

# --- geometry (1024 design space) ------------------------------------------
$Bubble = @{ X = 205.0; Y = 196.0; W = 614.0; H = 516.0; R = 124.0 }
$Tail = @(
    (New-Object System.Drawing.PointF(334, 690)),
    (New-Object System.Drawing.PointF(314, 828)),
    (New-Object System.Drawing.PointF(456, 704))
)
$Tri = @(
    (New-Object System.Drawing.PointF(470, 262)),
    (New-Object System.Drawing.PointF(470, 486)),
    (New-Object System.Drawing.PointF(676, 374))
)
$Bar1 = @{ X = 289.0; Y = 540.0; W = 446.0; H = 48.0; R = 24.0 }
$Bar2 = @{ X = 289.0; Y = 620.0; W = 312.0; H = 48.0; R = 24.0 }

# Optical centre of the mark (bubble body plus tail), used for every export.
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

function New-MarkPath {
    param([switch]$Simplified)

    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.FillMode = [System.Drawing.Drawing2D.FillMode]::Winding

    # Solid silhouette: bubble body, then tail unioned into it.
    Add-RoundedRect -Path $path -X $Bubble.X -Y $Bubble.Y -W $Bubble.W -H $Bubble.H -R $Bubble.R -Clockwise $true
    $path.AddPolygon((Set-Winding -Points $Tail -Clockwise $true))

    # Punched-out glyph. At 48px the bars turn to mush, so the favicon keeps
    # only the play triangle.
    $path.AddPolygon((Set-Winding -Points $Tri -Clockwise $false))
    if (-not $Simplified) {
        Add-RoundedRect -Path $path -X $Bar1.X -Y $Bar1.Y -W $Bar1.W -H $Bar1.H -R $Bar1.R -Clockwise $false
        Add-RoundedRect -Path $path -X $Bar2.X -Y $Bar2.Y -W $Bar2.W -H $Bar2.H -R $Bar2.R -Clockwise $false
    }

    return $path
}

function New-Render {
    param(
        [int]$Size,
        [double]$Scale = 1.0,
        [switch]$Opaque,                 # opaque white paper (icons, favicon)
        [string]$Fill = 'brand',         # brand | white
        [switch]$Simplified
    )

    $big = $Size * $SS

    $bmp = New-Object System.Drawing.Bitmap($big, $big, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)

    $s = ($big / 1024.0) * $Scale
    $g.TranslateTransform([float]($big / 2 - $CenterX * $s), [float]($big / 2 - $CenterY * $s))
    $g.ScaleTransform([float]$s, [float]$s)

    $color = if ($Fill -eq 'white') { $White } else { $Brand }
    $brush = New-Object System.Drawing.SolidBrush($color)
    $path = New-MarkPath -Simplified:$Simplified
    $g.FillPath($brush, $path)

    $path.Dispose()
    $brush.Dispose()
    $g.Dispose()

    # Downscale the transparent mark first, then lay it on the paper: resampling
    # an already-white backdrop would leave the paper at 254 instead of #FFFFFF.
    $layer = $bmp
    if ($big -ne $Size) {
        $layer = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $lg = [System.Drawing.Graphics]::FromImage($layer)
        $lg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $lg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $lg.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $lg.Clear([System.Drawing.Color]::Transparent)
        $lg.DrawImage($bmp, 0, 0, $Size, $Size)
        $lg.Dispose()
        $bmp.Dispose()
    }

    if (-not $Opaque) { return $layer }

    $out = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $og = [System.Drawing.Graphics]::FromImage($out)
    $og.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $og.Clear($White)
    $og.DrawImage($layer, 0, 0, $Size, $Size)
    $og.Dispose()
    $layer.Dispose()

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
Save-Png (New-Render -Size 1024 -Scale 1.0 -Opaque -Fill brand) 'icon.png' '1024 opaque'
Save-Png (New-Render -Size 1024 -Scale 1.0 -Opaque -Fill brand) 'android-icon-background.png' '1024 opaque'

# Android adaptive layers: keep the mark inside the 66dp safe zone.
Save-Png (New-Render -Size 1024 -Scale 0.72 -Fill brand) 'android-icon-foreground.png' '1024 alpha, 0.72 scale'
Save-Png (New-Render -Size 432 -Scale 0.72 -Fill white) 'android-icon-monochrome.png' '432 alpha, themed'

# Splash mark keeps the previous optical size (~33% of the canvas).
Save-Png (New-Render -Size 512 -Scale 0.272 -Fill brand) 'splash-icon.png' '512 alpha'

# Favicon is a simplified mark: below ~32px the subtitle bars turn to mush.
Save-Png (New-Render -Size 48 -Scale 0.88 -Opaque -Fill brand -Simplified) 'favicon.png' '48 opaque, triangle only'

Write-Output 'done'