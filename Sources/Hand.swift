import Foundation

private var activity: NSObjectProtocol?
/// Tells macOS that times count in this program: no App Nap, and nobody collects its timers to save power. In the first run on GitHub 20 ms became 56.
func keepAwake() {
    activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "measures times")
    var rule = task_qos_policy(task_latency_qos_tier: task_latency_qos_t(LATENCY_QOS_TIER_0.rawValue), task_throughput_qos_tier: task_throughput_qos_t(THROUGHPUT_QOS_TIER_0.rawValue))
    let size = mach_msg_type_number_t(MemoryLayout<task_qos_policy>.size / MemoryLayout<integer_t>.size)
    for kind in [TASK_BASE_QOS_POLICY, TASK_OVERRIDE_QOS_POLICY] {
        _ = withUnsafeMutablePointer(to: &rule) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(size)) { task_policy_set(mach_task_self_, task_policy_flavor_t(kind), $0, size) } }
    }
}

/// The hand: a thread of its own that only sends clicks and keys and waits between them. macOS lets it go before everything else, as it does with sound, also when all cores are busy.
/// Whoever looks, reads what the test windows say, or starts apps does it on another thread.
enum Hand {
    private static let begin = DispatchSemaphore(value: 0), done = DispatchSemaphore(value: 0)
    private static var work: () -> Void = {}
    /// Did macOS agree to let it go first? Known after the first thing it did. If not, it has the highest ordinary priority.
    private(set) static var first = false
    private static let thread: Thread = {
        let t = Thread { first = goFirst(); while true { begin.wait(); work(); work = {}; done.signal() } }
        t.name = "hand"; t.qualityOfService = .userInteractive; t.start(); return t
    }()
    /// Does this on the hand's thread and waits for it. Everything whose pauses count belongs into one call: between two calls time passes that nobody planned.
    @discardableResult static func does<T>(_ what: @escaping () -> T) -> T {
        if Thread.current === thread { return what() }
        var got: T?; work = { got = what() }; begin.signal(); done.wait(); return got!
    }

    /// So many ms before the end it stops sleeping and looks at the clock again and again. A sleeping program is woken late, on a virtual Mac by the Mac underneath, too; so a short pause is not slept at all.
    /// If it was woken later than that leaves room for, it stops sleeping earlier from then on.
    private static var early = 60.0
    /// Waits exactly until this moment (see now()). Only for the hand; others rest().
    static func wait(until end: Double) {
        let goal = end - early
        if now() < goal { mach_wait_until(ticks(goal)); early = min(150, max(early, now() - goal + 30)) }
        while now() < end {}
    }
    static func wait(_ ms: Double) { wait(until: now() + ms) }

    private static let base: mach_timebase_info_data_t = { var b = mach_timebase_info_data_t(); mach_timebase_info(&b); return b }()
    private static func ticks(_ ms: Double) -> UInt64 { UInt64(ms * 1e6 * Double(base.denom) / Double(base.numer)) }
    private static func goFirst() -> Bool {
        var rule = thread_time_constraint_policy(period: 0, computation: UInt32(ticks(5)), constraint: UInt32(ticks(10)), preemptible: 1)
        let size = mach_msg_type_number_t(MemoryLayout<thread_time_constraint_policy>.size / MemoryLayout<integer_t>.size)
        return withUnsafeMutablePointer(to: &rule) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(size)) { thread_policy_set(pthread_mach_thread_np(pthread_self()), thread_policy_flavor_t(THREAD_TIME_CONSTRAINT_POLICY), $0, size) } } == KERN_SUCCESS
    }
}
