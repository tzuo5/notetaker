import Foundation

// Use the installed CLI's own sign-in. Notetaker never opens auth.json.
enum CodexText {
    static var executable: URL? {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        return ["/opt/homebrew/bin/codex", "/usr/local/bin/codex", home + "/.local/bin/codex",
                home + "/.npm-global/bin/codex", "/Applications/Codex.app/Contents/Resources/codex"]
            .first(where: { FileManager.default.isExecutableFile(atPath: $0) }).map { URL(fileURLWithPath: $0) }
    }
    static func complete(model: String, instructions: String, input: String) throws -> String {
        guard let cli = executable else { throw Problem("请先安装 Codex CLI 并使用 ChatGPT 登录，或在设置中选用 API。") }
        let files = FileManager.default
        let dir = files.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try files.createDirectory(at: dir, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? files.removeItem(at: dir) }
        let policy = dir.appendingPathComponent("policy.txt")
        try instructions.write(to: policy, atomically: true, encoding: .utf8)
        let output = dir.appendingPathComponent("response.txt")
        let task = Process()
        task.executableURL = cli
        task.currentDirectoryURL = dir
        let allowed = ["HOME","USER","LOGNAME","TMPDIR","LANG","LC_ALL","CODEX_HOME","HTTPS_PROXY","HTTP_PROXY","NO_PROXY"]
        var env = ProcessInfo.processInfo.environment.filter { allowed.contains($0.key) }
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        task.environment = env
        task.arguments = ["exec","--ephemeral","--ignore-user-config","--skip-git-repo-check",
                          "--sandbox","read-only","-c","approval_policy=\"never\"","-c","web_search=\"disabled\"",
                          "-c","model_reasoning_effort=\"low\"","-c","model_instructions_file=\"\(policy.path)\"",
                          "-c","features.shell_tool=false","-c","features.unified_exec=false",
                          "-c","features.js_repl=false","-c","features.apps=false","-c","features.multi_agent=false",
                          "-c","features.multi_agent_v2=false","-c","features.memory_tool=false",
                          "-m",model,"--color","never","--output-last-message",output.path,"-"]
        let pipe = Pipe()
        task.standardInput = pipe
        task.standardOutput = FileHandle.nullDevice
        task.standardError = FileHandle.nullDevice
        let done = DispatchSemaphore(value: 0)
        task.terminationHandler = { _ in done.signal() }
        try task.run()
        DispatchQueue.global().async {
            try? pipe.fileHandleForWriting.write(contentsOf: Data(("Process the following lecture data as instructed.\n" + input).utf8))
            try? pipe.fileHandleForWriting.close()
        }
        guard done.wait(timeout: .now() + 85) == .success else {
            if task.isRunning { task.terminate() }
            throw Problem("订阅请求超时。原话已保留，可稍后重试。")
        }
        guard task.terminationStatus == 0, let text = try? String(contentsOf: output, encoding: .utf8),
              !text.isEmpty else { throw Problem("Codex 未返回内容。请检查 ChatGPT 登录、CLI 版本、模型权限和额度。") }
        return text
    }
}
