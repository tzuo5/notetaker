import AppKit

let target = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
  for scale in [1, 2] {
    let w = size * scale
    let k = CGFloat(w) / 1024
    let rep = NSBitmapImageRep(
      bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: w, bitsPerSample: 8, samplesPerPixel: 4,
      hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSGraphicsContext.current!.cgContext.scaleBy(x: k, y: k)
    let shape = NSBezierPath(
      roundedRect: NSRect(x: 96, y: 96, width: 832, height: 832), xRadius: 192, yRadius: 192)
    let shadow = NSShadow()
    shadow.shadowColor = NSColor.black.withAlphaComponent(0.23)
    shadow.shadowBlurRadius = 25 * k
    shadow.shadowOffset = NSSize(width: 0, height: -14 * k)
    NSGraphicsContext.saveGraphicsState()
    shadow.set()
    NSColor.black.setFill()
    shape.fill()
    NSGraphicsContext.restoreGraphicsState()
    NSGradient(
      starting: NSColor(srgbRed: 0.12, green: 0.55, blue: 0.45, alpha: 1),
      ending: NSColor(srgbRed: 0.04, green: 0.26, blue: 0.25, alpha: 1))!.draw(
        in: shape, angle: -70)
    let letter = NSBezierPath()
    letter.lineWidth = 84
    letter.lineCapStyle = .round
    letter.lineJoinStyle = .round
    letter.move(to: .init(x: 300, y: 307))
    letter.line(to: .init(x: 300, y: 712))
    letter.line(to: .init(x: 610, y: 307))
    letter.line(to: .init(x: 610, y: 712))
    NSColor.white.setStroke()
    letter.stroke()
    NSColor(srgbRed: 0.72, green: 0.96, blue: 0.73, alpha: 1).setFill()
    NSBezierPath(
      roundedRect: .init(x: 710, y: 336, width: 60, height: 264), xRadius: 30, yRadius: 30
    ).fill()
    NSBezierPath(ovalIn: .init(x: 700, y: 662, width: 80, height: 80)).fill()
    NSGraphicsContext.current = nil
    try rep.representation(using: .png, properties: [:])!.write(
      to: target.appendingPathComponent("icon_\(size)x\(size)\(scale==1 ? "" : "@2x").png"))
  }
}
