import Foundation

@main struct CustomCheck {
  static func main() async throws {
    let account = Account(
      provider: "custom", model: "unit-test",
      endpoint: "http://127.0.0.1:\(CommandLine.arguments[1])/v1")
    let text = try await Inference.run("test", payload: "{}", account: account)
    precondition(text == "{\"ok\":true}")
    var invalid = account
    invalid.endpoint = "http://example.com"
    precondition((try? invalid.validate()) == nil)
    print("Custom endpoint OK")
  }
}
