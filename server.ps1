param(
    [int]$Port = 5500
)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$rootDir = [System.IO.Path]::GetFullPath($PSScriptRoot)

$mimeTypes = @{
    ".html"        = "text/html; charset=utf-8"
    ".css"         = "text/css; charset=utf-8"
    ".js"          = "application/javascript; charset=utf-8"
    ".json"        = "application/json; charset=utf-8"
    ".webmanifest" = "application/manifest+json; charset=utf-8"
    ".woff2"       = "font/woff2"
    ".webp"        = "image/webp"
    ".png"         = "image/png"
    ".jpg"         = "image/jpeg"
    ".jpeg"        = "image/jpeg"
    ".svg"         = "image/svg+xml"
    ".ico"         = "image/x-icon"
}

$candidatePorts = @($Port, 5500, 3000, 4173, 8888, 18080) | Select-Object -Unique
$listener = $null
$boundPort = 0
foreach ($p in $candidatePorts) {
    try {
        $tmp = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::IPv6Any, $p)
        $tmp.Server.DualMode = $true
        $tmp.Start(128)
        $listener = $tmp
        $boundPort = $p
        break
    } catch {
        try {
            $tmp4 = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $p)
            $tmp4.Start(128)
            $listener = $tmp4
            $boundPort = $p
            break
        } catch {
            # Port in use or in Windows excluded port range; try next
        }
    }
}
if (-not $listener) { throw "Could not bind any local preview port." }
Write-Output "Local server running at http://localhost:$boundPort/ and http://127.0.0.1:$boundPort/ (serving $rootDir)"

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $stream = $client.GetStream()
            $stream.ReadTimeout = 5000
            $stream.WriteTimeout = 5000
            $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrEmpty($requestLine)) {
                $client.Close()
                continue
            }
            # Drain headers
            while ($true) {
                $hdr = $reader.ReadLine()
                if ([string]::IsNullOrEmpty($hdr)) { break }
            }

            $parts = $requestLine -split ' '
            $method = $parts[0]
            $rawTarget = if ($parts.Length -ge 2) { $parts[1] } else { "/" }
            $urlPath = ($rawTarget -split '\?')[0]
            $urlPath = [System.Uri]::UnescapeDataString($urlPath)
            if ($urlPath -eq "/" -or $urlPath -eq "") { $urlPath = "/index.html" }

            $relPath = $urlPath.TrimStart('/') -replace '/', '\'
            $candidatePath = [System.IO.Path]::GetFullPath((Join-Path $rootDir $relPath))

            if (-not $candidatePath.StartsWith($rootDir, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $candidatePath -PathType Leaf)) {
                $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
                $headerStr = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($bodyBytes.Length)`r`nConnection: close`r`n`r`n"
                $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerStr)
                $stream.Write($headerBytes, 0, $headerBytes.Length)
                if ($method -ne "HEAD") { $stream.Write($bodyBytes, 0, $bodyBytes.Length) }
            } else {
                $ext = [System.IO.Path]::GetExtension($candidatePath).ToLowerInvariant()
                $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
                if ($candidatePath.EndsWith("manifest.json", [System.StringComparison]::OrdinalIgnoreCase)) {
                    $contentType = "application/manifest+json; charset=utf-8"
                }
                $fileBytes = [System.IO.File]::ReadAllBytes($candidatePath)
                $cacheHeader = if ($ext -in @(".woff2", ".webp", ".png", ".svg")) { "public, max-age=86400" } else { "no-cache" }
                $headerStr = "HTTP/1.1 200 OK`r`nContent-Type: $contentType`r`nContent-Length: $($fileBytes.Length)`r`nCache-Control: $cacheHeader`r`nConnection: close`r`n`r`n"
                $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerStr)
                $stream.Write($headerBytes, 0, $headerBytes.Length)
                if ($method -ne "HEAD") { $stream.Write($fileBytes, 0, $fileBytes.Length) }
            }
            $stream.Flush()
        } catch {
            # Ignore client disconnect
        } finally {
            $client.Close()
        }
    }
} finally {
    $listener.Stop()
}
