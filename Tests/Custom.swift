import Foundation

@main struct CustomCheck {
  static func main() async throws {
    let account = Account(
      provider: "custom", model: "unit-test",
      endpoint: "http://127.0.0.1:\(CommandLine.arguments[1])/v1")
    let text = try await Inference.run("test", payload: "{}", account: account)
    precondition(text == "{\"ok\":true}")
    let translated = try await Inference.run(
      "translate", payload: #"{"target":"zh-Hans","lines":[{"id":0,"text":"Memory"}]}"#,
      account: account)
    precondition(translated == #"{"lines":[{"id":0,"text":"内存"}]}"#)
    let photo = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: photo) }
    try Data("preview".utf8).write(to: photo, options: .withoutOverwriting)
    let picture = try await Inference.run(
      "picture", payload: #"{"candidates":[]}"#, account: account, image: photo)
    precondition(picture == #"{"title":"RAM","redraw":false}"#)
    let invalidImage = try? await Inference.run(
      "translate", payload: "{}", account: account, image: photo)
    precondition(invalidImage == nil)
    var invalid = account
    invalid.endpoint = "http://example.com"
    precondition((try? invalid.validate()) == nil)
    print("Custom text, translation and vision endpoint OK")
  }
}
