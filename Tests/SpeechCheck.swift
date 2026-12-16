import Foundation
import AVFoundation
@main struct SpeechCheck {
    @MainActor static func main() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let speech = LectureSpeech()
        let source = URL(filePath: CommandLine.arguments[1])
        var lines = [Caption]()
        try await speech.run(language:"en-US",source:source,folder:folder,onState: { print($0,$1) }, onText: {
            if $0.final { lines.append($0); print($0.start, $0.text) }
        })
        precondition(lines.count >= 3 && lines.last!.end > 10)
        precondition(lines.map{$0.text.lowercased()}.joined().contains("velocity"))
        let url = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil).first!
        let player = try AVAudioPlayer(contentsOf: url)
        player.currentTime = lines[2].start
        precondition(abs(player.currentTime - lines[2].start) < 0.2)
        print("Replay index OK")
    }
}
