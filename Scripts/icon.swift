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
      starting: NSColor(srgbRed: 0.91, green: 0.55, blue: 0.42, alpha: 1),
      ending: NSColor(srgbRed: 0.74, green: 0.32, blue: 0.19, alpha: 1))!.draw(
        in: shape, angle: -80)
    // Match the folded pages in the toolbar mark, in a 32-point square.
    let pages = NSBezierPath()
    for outline: [(CGFloat, CGFloat)] in [
      [(2, 8.5), (13, 13), (13, 27), (2, 22.4)],
      [(30, 8.5), (19, 13), (19, 27), (30, 22.4)],
      [(15, 11), (8, 4.8), (8, 9.4), (15, 12.5)],
      [(17, 11), (24, 4.8), (24, 9.4), (17, 12.5)],
      [(14.6, 13), (17.4, 13), (17.4, 28), (14.6, 28)],
    ] {
      for (index, vertex) in outline.enumerated() {
        let point = NSPoint(x: 512 + (vertex.0 - 16) * 19, y: 512 - (vertex.1 - 16.4) * 19)
        if index == 0 { pages.move(to: point) } else { pages.line(to: point) }
      }
      pages.close()
    }
    NSColor(srgbRed: 1, green: 0.98, blue: 0.93, alpha: 1).setFill()
    pages.fill()
    NSGraphicsContext.current = nil
    try rep.representation(using: .png, properties: [:])!.write(
      to: target.appendingPathComponent("icon_\(size)x\(size)\(scale==1 ? "" : "@2x").png"))
  }
}
