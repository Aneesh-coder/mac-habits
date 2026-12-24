import AppKit
import SwiftUI

/// The test windows, a program of their own. It says on its output what really arrived and when, and takes orders on its input.
func tell(_ what: String, _ more: [String: Any] = [:]) {
    var line = more; line["e"] = what; line["t"] = now()
    FileHandle.standardOutput.write(Data((json(line) + "\n").utf8))
}

final class RawView: NSView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func draw(_ dirty: NSRect) { NSColor.systemTeal.setFill(); dirty.fill() }
    override func mouseDown(with event: NSEvent) { tell("down", ["id": "raw", "n": event.clickCount]) }
    override func mouseUp(with event: NSEvent) { tell("up", ["id": "raw", "n": event.clickCount]) }
}
final class Patch: NSView {
    var on = false { didSet { needsDisplay = true } }
    override func draw(_ dirty: NSRect) { (on ? NSColor.black : NSColor.white).setFill(); dirty.fill() }
}

final class Model: ObservableObject {
    @Published var count = 0
    @Published var text = ""
}
/// Behind each SwiftUI part lies an empty AppKit view, which knows its place on the screen on every macOS.
var markers: [String: NSView] = [:]
struct Marker: NSViewRepresentable {
    let id: String
    func makeNSView(context: Context) -> NSView { let v = NSView(); markers[id] = v; return v }
    func updateNSView(_ view: NSView, context: Context) {}
}
extension View { func placed(_ id: String) -> some View { accessibilityIdentifier(id).background(Marker(id: id)) } }
struct Panel: View {
    @ObservedObject var model: Model
    var body: some View {
        VStack(spacing: 16) {
            HStack {
                Button("Alpha") { tell("click", ["id": "s-a"]) }.placed("s-a")
                Button("Beta") { tell("click", ["id": "s-b"]) }.placed("s-b")
                Button("Count") { model.count += 1; tell("click", ["id": "s-count", "value": model.count]) }.placed("s-count")
            }
            Text("total \(model.count)").font(.system(size: 28)).accessibilityIdentifier("s-total")
            Rectangle().fill(model.count % 2 == 0 ? Color.white : Color.black).frame(width: 60, height: 24).placed("s-patch")
            TextField("words", text: $model.text).accessibilityIdentifier("s-text").onChange(of: model.text) { _, new in tell("text", ["id": "s-text", "length": new.count, "right": rightLetters(new)]) }
        }
        .padding(24).frame(width: 420, height: 260)
    }
}
/// How many letters of abcdefgh… stand there in the right order: what is lost or swapped shows as a smaller number.
func rightLetters(_ text: String) -> Int { var next = 0; for c in text { if c == typedLetters[next % typedLetters.count] { next += 1 } }; return next }
let typedLetters = Array("abcdefghijklmnopqrstuvwxyz")

final class TestWindows: NSObject, NSApplicationDelegate, NSTextFieldDelegate {
    let model = Model()
    var windows: [String: NSWindow] = [:]
    var parts: [String: NSView] = [:]
    var total = 0, sheet: NSWindow?
    let quiet: Bool
    init(quiet: Bool) { self.quiet = quiet }

    func button(_ id: String, _ title: String, _ frame: NSRect, in view: NSView) {
        let b = NSButton(title: title, target: self, action: #selector(pressed)); b.frame = frame; b.identifier = .init(id); b.setAccessibilityIdentifier(id)
        view.addSubview(b); parts[id] = b
    }
    func field(_ id: String, _ frame: NSRect, in view: NSView) {
        let f = NSTextField(frame: frame); f.identifier = .init(id); f.setAccessibilityIdentifier(id); f.delegate = self
        view.addSubview(f); parts[id] = f
    }
    func applicationDidFinishLaunching(_ note: Notification) {
        let kit = NSWindow(contentRect: NSRect(x: 80, y: 320, width: 480, height: 320), styleMask: [.titled, .closable], backing: .buffered, defer: false)
        kit.title = "Habits AppKit"; kit.isReleasedWhenClosed = false
        let view = kit.contentView!
        let raw = RawView(frame: NSRect(x: 20, y: 190, width: 200, height: 110)); view.addSubview(raw); parts["raw"] = raw
        button("a", "Alpha", NSRect(x: 240, y: 260, width: 100, height: 32), in: view)
        button("b", "Beta", NSRect(x: 350, y: 260, width: 100, height: 32), in: view)
        button("count", "Count", NSRect(x: 240, y: 215, width: 100, height: 32), in: view)
        button("open", "Window", NSRect(x: 350, y: 215, width: 100, height: 32), in: view)
        button("sheet", "Sheet", NSRect(x: 240, y: 170, width: 100, height: 32), in: view)
        let label = NSTextField(labelWithString: "total 0"); label.frame = NSRect(x: 20, y: 120, width: 200, height: 36); label.font = .systemFont(ofSize: 24); label.setAccessibilityIdentifier("total"); view.addSubview(label); parts["total"] = label
        let patch = Patch(frame: NSRect(x: 240, y: 120, width: 60, height: 24)); view.addSubview(patch); parts["patch"] = patch
        field("text", NSRect(x: 20, y: 60, width: 420, height: 26), in: view)
        let swift = NSWindow(contentRect: NSRect(x: 600, y: 320, width: 420, height: 260), styleMask: [.titled, .closable], backing: .buffered, defer: false)
        swift.title = "Habits SwiftUI"; swift.isReleasedWhenClosed = false; swift.contentView = NSHostingView(rootView: Panel(model: model))
        windows = ["kit": kit, "swift": swift]
        let bar = NSMenu(); let first = NSMenuItem(); bar.addItem(first); first.submenu = NSMenu(title: "Habits")
        let second = NSMenuItem(); bar.addItem(second); let tools = NSMenu(title: "Tools"); second.submenu = tools
        for name in ["One", "Two", "Three"] { let item = NSMenuItem(title: name, action: #selector(chosen), keyEquivalent: ""); item.target = self; tools.addItem(item) }
        NSApp.mainMenu = bar
        for w in [swift, kit] { if quiet { w.orderBack(nil) } else { w.makeKeyAndOrderFront(nil) } }
        if !quiet { NSApp.activate(ignoringOtherApps: true) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.places("ready") }
        Thread.detachNewThread {
            while let line = readLine() { if let order = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] { DispatchQueue.main.async { self.take(order) } } }
            exit(0)   // Whoever measures is gone, so these windows go, too.
        }
    }
    func global(_ view: NSView) -> [Double] {
        guard let w = view.window, let screen = NSScreen.screens.first else { return [] }
        let r = w.convertToScreen(view.convert(view.bounds, to: nil)); return [r.minX, screen.frame.maxY - r.maxY, r.width, r.height]
    }
    func places(_ why: String) {
        var all = parts.filter { $0.value.window != nil }.mapValues { global($0) }
        for (name, w) in windows { if let v = w.contentView { all["window-" + name] = global(v) } }
        for (id, v) in markers where v.window != nil { all[id] = global(v) }
        tell(why, ["pid": Int(getpid()), "places": all, "numbers": windows.mapValues { $0.windowNumber }])
    }
    @objc func pressed(_ sender: NSButton) {
        let id = sender.identifier!.rawValue
        if id == "count" { total += 1; (parts["total"] as! NSTextField).stringValue = "total \(total)"; (parts["patch"] as! Patch).on.toggle() }
        tell("click", ["id": id, "value": total])
        if id == "open" { extra() }
        if id == "sheet" { ask() }
        if id == "ok", let s = sheet { windows["kit"]!.endSheet(s); sheet = nil }
        if id == "ok" { tell("closed", ["id": "sheet"]) }
    }
    @objc func chosen(_ sender: NSMenuItem) { tell("menu", ["id": sender.title]) }
    func extra() {
        windows["extra"]?.close()
        let w = NSWindow(contentRect: NSRect(x: 160, y: 120, width: 360, height: 120), styleMask: [.titled, .closable], backing: .buffered, defer: false)
        w.title = "Habits New"; w.isReleasedWhenClosed = false; field("new", NSRect(x: 20, y: 40, width: 320, height: 26), in: w.contentView!); w.initialFirstResponder = parts["new"]
        windows["extra"] = w; if quiet { w.orderBack(nil) } else { w.makeKeyAndOrderFront(nil) }
        w.makeFirstResponder(parts["new"]); tell("opened", ["id": "extra"])
    }
    func ask() {
        let s = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 260, height: 120), styleMask: [.titled], backing: .buffered, defer: false)
        s.title = "Habits Sheet"; button("ok", "OK", NSRect(x: 80, y: 30, width: 100, height: 32), in: s.contentView!); sheet = s
        windows["kit"]!.beginSheet(s) { _ in }
        // Where the button will stand when the sheet has come all the way.
        places("sheet")
    }
    func controlTextDidChange(_ note: Notification) {
        guard let f = note.object as? NSTextField else { return }
        tell("text", ["id": f.identifier?.rawValue ?? "", "length": f.stringValue.count, "right": rightLetters(f.stringValue)])
    }
    func take(_ order: [String: Any]) {
        switch order["do"] as? String {
        case "places": places("places")
        case "front": NSApp.activate(ignoringOtherApps: true); for n in [order["window"] as? String ?? "kit"] { windows[n]?.makeKeyAndOrderFront(nil) }; tell("front")
        case "clear":
            for id in ["text", "new"] { (parts[id] as? NSTextField)?.stringValue = "" }
            model.text = ""; windows["extra"]?.close(); if let s = sheet { windows["kit"]!.endSheet(s); sheet = nil }
            tell("clear")
        case "focus": if let v = parts["text"] { windows["kit"]!.makeFirstResponder(v) }; tell("focus")
        case "event": own(order)
        case "look":
            let w = windows["kit"]!, r = global(parts["patch"]!), t = now()
            let mark = Pixels.mark(CGRect(x: r[0], y: r[1], width: r[2], height: r[3]), window: UInt32(w.windowNumber))
            tell("look", ["mark": mark.map { String($0) } ?? "none", "ms": now() - t])
        case "quit": exit(0)
        default: tell("unknown")
        }
    }
    /// Only for the check of this program itself: the same clicks and keys, given to these windows from the inside. Nothing else on the Mac gets them.
    func own(_ order: [String: Any]) {
        guard let kind = order["kind"] as? String, let name = order["window"] as? String, let w = name == "sheet" ? sheet : windows[name], let screen = NSScreen.screens.first else { return }
        let time = ProcessInfo.processInfo.systemUptime
        if kind == "key" {
            for type in [NSEvent.EventType.keyDown, .keyUp] {
                let text = order["text"] as? String ?? ""
                if let e = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: time, windowNumber: w.windowNumber, context: nil, characters: text, charactersIgnoringModifiers: text, isARepeat: false, keyCode: 0) { NSApp.postEvent(e, atStart: false) }
            }
            return
        }
        let p = w.convertPoint(fromScreen: NSPoint(x: order["x"] as! Double, y: screen.frame.maxY - (order["y"] as! Double)))
        if let e = NSEvent.mouseEvent(with: kind == "down" ? .leftMouseDown : .leftMouseUp, location: p, modifierFlags: [], timestamp: time, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: order["n"] as? Int ?? 1, pressure: kind == "down" ? 1 : 0) { NSApp.postEvent(e, atStart: false) }
    }
}
func runWindows(quiet: Bool) -> Never {
    keepAwake(); let app = NSApplication.shared, windows = TestWindows(quiet: quiet)
    app.setActivationPolicy(quiet ? .accessory : .regular); app.delegate = windows
    withExtendedLifetime(windows) { app.run() }
    exit(0)
}
