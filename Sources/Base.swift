import AppKit

/// Milliseconds since the Mac started, the same clock that macOS stamps its events with.
func now() -> Double { Double(clock_gettime_nsec_np(CLOCK_UPTIME_RAW)) / 1e6 }
/// Rests at least so long. It can become a little more, so it is only for pauses that no try is about. What has to be exact waits in the hand (Hand.wait).
func rest(_ ms: Double) { if ms > 0 { usleep(useconds_t(ms * 1000)) } }
/// Each scene has its own time. After `sceneEnd` it begins no new try, 10 s later nothing in it waits any more, and whoever watches this program (measure.js) ends it 15 s after that.
var sceneEnd = Double.infinity
/// Looks again and again until it is true. Gives back the time, or nil when it took too long.
@discardableResult func until(_ limit: Double, every: Double = 2, _ true_: () -> Bool) -> Double? {
    let end = min(now() + limit, sceneEnd + 10_000)
    // Next to nothing between two looks is not slept, so that `late.*` is as exact as the looks are quick.
    repeat { if true_() { return now() }; if every > 2 { rest(every) } else { let next = now() + every; while now() < next {} } } while now() < end
    return nil
}
func json(_ object: Any) -> String {
    (try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? "{}"
}
func say(_ text: String) { FileHandle.standardError.write(Data((text + "\n").utf8)) }

/// Real clicks and other apps only on a machine that GitHub made for this one job, or where somebody says that it is there for tests.
func forTests() -> Bool {
    let e = ProcessInfo.processInfo.environment
    return (e["GITHUB_ACTIONS"] == "true" && e["RUNNER_ENVIRONMENT"] == "github-hosted") || CommandLine.arguments.contains("--this-mac-is-only-for-tests")
}

/// Values that a scene tries for one habit at one place.
struct Plan { let scene, habit, place, unit: String, values: [Double] }
/// One of these values, to be tried now.
struct Turn { let habit, place, unit: String, x: Double }
/// Pauses in a try that it is not about, but that have to be right all the same: what they were meant to be, what they really were, and from when on the try says nothing any more (without `most`: when one isn't near what was meant).
struct Beside { let meant: Double, real: [Double], most: Double? }
/// The pauses between these moments.
func between(_ times: [Double]) -> [Double] { zip(times.dropFirst(), times).map { $0 - $1 } }

/// Everything that was measured. Numbers and fixed names only, never a text that stood on the screen.
final class Results {
    /// What the scenes of this run are going to try. It is written down before the first of them, so that the report can name the values that are missing.
    var planned: [Plan] = []
    private var begun: [[String]: Int] = [:]
    private var tries: [[String: Any]] = []
    private var times: [[String]: [Double]] = [:]
    private var notes: [[String]: Int] = [:]
    private var scenes: [[String: Any]] = []
    /// Every value of these habits once, all mixed. Those with the fewest tries come first, so a scene whose time is over early goes on with the missing ones next time.
    func turns(_ habits: [String], _ place: String) -> [Turn] {
        let all = Bench.plan.filter { habits.contains($0.habit) && $0.place == place }.flatMap { p in p.values.map { Turn(habit: p.habit, place: place, unit: p.unit, x: $0) } }
        return all.shuffled().map { ($0, begun[[$0.habit, place, String($0.x)], default: 0]) }.sorted { $0.1 < $1.1 }.map { $0.0 }
    }
    /// One try: of `sent` things `arrived` came. Every try of every scene is stored here and nowhere else, with the time that it really was; report.js decides under which value it counts.
    /// `real`: what the pause that the try is about really was. A row has several of them, and in the Calculator the time that each key was held, too.
    func tried(_ t: Turn, real: [Double], hold: [Double]? = nil, beside: [Beside] = [], sent: Int = 1, arrived: Int) {
        begun[[t.habit, t.place, String(t.x)], default: 0] += 1
        func neat(_ all: [Double]) -> [Double] { all.map { ($0 * 100).rounded() / 100 } }
        // If macOS didn't make one of the clicks or keys, there is no real time. Then none is written down, and the try is left out.
        let known = (real + (hold ?? []) + beside.flatMap(\.real)).allSatisfy(\.isFinite)
        var line: [String: Any] = ["habit": t.habit, "where": t.place, "unit": t.unit, "x": t.x, "real": known ? neat(real) : [], "sent": sent, "arrived": min(sent, max(0, arrived))]
        if known, let hold { line["hold"] = neat(hold) }
        if known, !beside.isEmpty { line["beside"] = beside.map { b in var one: [String: Any] = ["meant": b.meant, "real": neat(b.real)]; if let most = b.most { one["most"] = most }; return one } }
        tries.append(line)
    }
    /// One look at the tree or one picture. How long it took stands beside the `late.*` times of the same place.
    func look<T>(_ kind: String, _ place: String, _ ask: () -> T) -> T { let t = now(), got = ask(); time("look." + kind, place, now() - t); return got }
    func time(_ habit: String, _ place: String, _ ms: Double) { if ms.isFinite { times[[habit, place], default: []].append((ms * 100).rounded() / 100) } }
    func note(_ place: String, _ why: String) { notes[[place, why], default: 0] += 1 }
    /// A scene that was played, and whether its time was over before all its tries were done.
    func scene(_ name: String, _ pass: Int, _ ms: Double, cut: Bool) { scenes.append(["scene": name, "pass": pass, "ms": Int(ms), "cut": cut]) }
    var empty: Bool { tries.isEmpty && times.isEmpty }
    func plain() -> [String: Any] {
        func share(_ s: [Double], _ p: Double) -> Double { s[min(s.count - 1, Int(p * Double(s.count)))] }
        return [
            "scenes": scenes,
            "planned": planned.map { ["habit": $0.habit, "where": $0.place, "unit": $0.unit, "all": $0.values] as [String: Any] },
            "tries": tries,
            "times": times.sorted { ($0.key[0], $0.key[1]) < ($1.key[0], $1.key[1]) }.map { k, v in
                let s = v.sorted()
                return ["habit": k[0], "where": k[1], "unit": "ms", "n": s.count, "p10": share(s, 0.1), "p50": share(s, 0.5), "p90": share(s, 0.9), "max": s.last!, "all": v.count <= 400 ? v : stride(from: 0, to: v.count, by: v.count / 400 + 1).map { v[$0] }] as [String: Any] },
            "notes": notes.sorted { ($0.key[0], $0.key[1]) < ($1.key[0], $1.key[1]) }.map { ["where": $0.key[0], "why": $0.key[1], "times": $0.value] as [String: Any] },
        ]
    }
}

/// What this program may do here. Asking opens no window. macOS gives a program the rights of the one that started everything, so that one's name is told, too.
func rights() -> [String: Any] {
    typealias Who = @convention(c) (pid_t) -> pid_t
    let who = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "responsibility_get_pid_responsible_for_pid").map { unsafeBitCast($0, to: Who.self)(getpid()) } ?? -1
    var path = [CChar](repeating: 0, count: 4096)
    let holder = who > 0 && proc_pidpath(who, &path, 4096) > 0 ? URL(fileURLWithPath: String(cString: path)).lastPathComponent : ""
    return ["accessibility": AXIsProcessTrusted(), "events": CGPreflightPostEventAccess(), "screen": CGPreflightScreenCaptureAccess(), "heldBy": holder]
}
/// Which Mac this is. No name, no serial number, no user.
func thisMac() -> [String: Any] {
    func text(_ name: String) -> String {
        var size = 0; sysctlbyname(name, nil, &size, nil, 0)
        guard size > 0 else { return "" }
        var bytes = [CChar](repeating: 0, count: size); sysctlbyname(name, &bytes, &size, nil, 0)
        return String(cString: bytes)
    }
    func number(_ name: String) -> Int { var value: Int64 = 0; var size = 8; return sysctlbyname(name, &value, &size, nil, 0) == 0 ? Int(value) : -1 }
    let v = ProcessInfo.processInfo.operatingSystemVersion
    let screen = NSScreen.main
    var arch = "x86_64"
    #if arch(arm64)
    arch = "arm64"
    #endif
    return ["os": "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)", "build": text("kern.osversion"), "chip": text("machdep.cpu.brand_string"), "arch": arch,
            "cores": ProcessInfo.processInfo.activeProcessorCount, "memoryGB": Int(ProcessInfo.processInfo.physicalMemory >> 30), "virtual": number("kern.hv_vmm_present") == 1,
            "screen": [Int(screen?.frame.width ?? 0), Int(screen?.frame.height ?? 0)], "scale": Double(screen?.backingScaleFactor ?? 0), "doubleClickMs": NSEvent.doubleClickInterval * 1000]
}

/// The picture of a small place on the screen as one number, so that a change shows. The function is called by its
/// name because newer SDKs hide it; if a macOS no longer has it or it gives nothing, nothing is measured from pictures and a note says so (main.swift).
enum Pixels {
    typealias Take = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
    static let take: Take? = dlsym(dlopen("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics", RTLD_LAZY), "CGWindowListCreateImage").map { unsafeBitCast($0, to: Take.self) }
    /// Without the right to see the screen nothing is asked for: macOS would put a question in front of everything.
    static var allowed = true
    static func mark(_ place: CGRect, window: UInt32 = 0) -> UInt64? {
        guard allowed else { return nil }
        // 1: everything on the screen, 8: only this window. 16: one dot a point.
        guard let image = take?(place, window == 0 ? 1 : 8, window, 16)?.takeRetainedValue(), let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else { return nil }
        var hash: UInt64 = 14695981039346656037
        for row in 0..<image.height { for x in 0..<(image.width * image.bitsPerPixel / 8) { hash = (hash ^ UInt64(bytes[row * image.bytesPerRow + x])) &* 1099511628211 } }
        return hash
    }
    /// Does this place look other than it did? No picture is no answer, not a change.
    static func changed(_ place: CGRect, _ old: UInt64) -> Bool { mark(place).map { $0 != old } ?? false }
}
