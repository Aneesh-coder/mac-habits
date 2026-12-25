import AppKit

/// Watches a web page in Safari from the order to show it until nothing changes any more, and writes down what the tree said when. It decides nothing: explore/times.js makes the times out of it.
/// It takes part once at the most, and only as it was told before: a click, or some letters, so many ms after a moment that is named.
enum Page {
    /// What could be anywhere in the toolbar or beside it and holds no page.
    static let beside: Set<String> = ["AXToolbar", "AXButton", "AXRadioButton", "AXMenuButton", "AXPopUpButton", "AXImage", "AXScrollBar", "AXSplitter", "AXStaticText", "AXTextField", "AXOpaqueProviderGroup", "AXOutline"]
    /// The page in a window: the first one from the top, without looking into it.
    static func web(_ window: AXUIElement) -> AXUIElement? {
        var line = [window], i = 0
        while i < line.count, i < 80 {
            if let v = Look.many(line[i], ["AXRole", "AXChildren"]) { let role = v[0] as? String ?? ""; if role == "AXWebArea" { return line[i] }; if !beside.contains(role) { line += Look.kids(v[1]) } }
            i += 1
        }
        return nil
    }
    /// The field with the address and the button that says whether it still loads.
    static func bar(_ window: AXUIElement) -> (field: AXUIElement?, button: AXUIElement?, bottom: CGFloat) {
        guard let toolbar = Tree.children(window).first(where: { Tree.text($0, "AXRole") == "AXToolbar" }) else { return (nil, nil, 0) }
        var line = [toolbar], i = 0, field: AXUIElement?, button: AXUIElement?
        while i < line.count, i < 60, field == nil || button == nil {
            if let v = Look.many(line[i], ["AXRole", "AXIdentifier", "AXDescription", "AXTitle", "AXChildren"]) {
                let role = v[0] as? String ?? "", id = v[1] as? String ?? "", says = [v[2], v[3]].compactMap { $0 as? String }.first { !$0.isEmpty } ?? ""
                if id.hasPrefix("WEB_BROWSER_ADDRESS") { field = line[i] } else if role == "AXButton", id.hasPrefix("Reload") || id.hasPrefix("Stop") || says.hasPrefix("Reload") || says.hasPrefix("Stop") { button = line[i] }
                line += Look.kids(v[4])
            }
            i += 1
        }
        return (field, button, Tree.frame(toolbar)?.maxY ?? 0)
    }
    /// Goes through a page as it is read, and stops where it is told to.
    static func walk(_ top: AXUIElement, most: Int, _ names: [String], _ stop: (AXUIElement, [AnyObject?]) -> Bool) -> AXUIElement? {
        var stack = [top], n = 0
        while let e = stack.popLast(), n < most {
            n += 1
            guard let v = Look.many(e, names + ["AXChildren"]) else { continue }
            if stop(e, v) { return e }
            stack += Look.kids(v[names.count]).reversed()
        }
        return nil
    }
    /// The first words of a page, or the ones that are waited for.
    static func words(_ web: AXUIElement, _ want: String?) -> String? {
        var got: String?
        _ = walk(web, most: want == nil ? 400 : 900, ["AXRole", "AXValue"]) { _, v in
            guard v[0] as? String == "AXStaticText", let s = (v[1] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty, want.map({ s.contains($0) }) ?? true else { return false }
            got = String(s.prefix(60)); return true
        }
        return got
    }
    /// The link, button or field that is looked for: by its identifier in the page, or by where it leads.
    /// A page can have several links to the same place, also some that nobody sees: `seen` says which ones count.
    static func aim(_ web: AXUIElement, id: String?, url: String?, seen: (CGRect) -> Bool) -> AXUIElement? {
        guard id != nil || url != nil else { return nil }
        let end = now() + 600, plain = { (s: String) in s.hasSuffix("/") ? String(s.dropLast()) : s }
        return walk(web, most: 2500, [id == nil ? "AXURL" : "AXDOMIdentifier", "AXSize", "AXRole"]) { e, v in
            if now() > end { return true }
            let size = v[1].flatMap { CFGetTypeID($0) == AXValueGetTypeID() ? $0 : nil }.map { (v: AnyObject) -> CGSize in var s = CGSize.zero; AXValueGetValue(v as! AXValue, .cgSize, &s); return s } ?? .zero
            guard size.width > 3, size.height > 3 else { return false }
            if let id { return v[0] as? String == id }
            return v[2] as? String == "AXLink" && (v[0] as? URL).map { plain($0.absoluteString) } == url.map(plain) && (Tree.frame(e).map(seen) ?? false)
        }.flatMap { e in id.map { Tree.text(e, "AXDOMIdentifier") == $0 } ?? (Tree.text(e, "AXRole") == "AXLink") ? e : nil }
    }

    /// The links that can be seen now, with what they are called and where they lead, and whether something on the page speaks of cookies.
    static func links(_ pid: pid_t, limit: Double) -> [String: Any] {
        guard let w = Tree.read(Tree.app(pid), "AXFocusedWindow"), CFGetTypeID(w) == AXUIElementGetTypeID(), let page = web(w as! AXUIElement), let frame = Tree.frame(w as! AXUIElement) else { return ["error": "no page"] }
        let end = now() + limit, bottom = bar(w as! AXUIElement).bottom; var links: [[String: Any]] = [], cookies = false
        _ = walk(page, most: 4000, ["AXRole", "AXTitle", "AXDescription", "AXValue", "AXURL"]) { e, v in
            if now() > end { return true }
            let role = v[0] as? String ?? "", said = [v[1], v[2], v[3]].compactMap { $0 as? String }.first { !$0.isEmpty } ?? ""
            if ["AXStaticText", "AXHeading", "AXButton"].contains(role), said.range(of: "cookie", options: .caseInsensitive) != nil { cookies = true }
            guard role == "AXLink", links.count < 80, let url = v[4] as? URL, let r = Tree.frame(e), r.width > 20, r.height > 10, frame.contains(r), r.minY > bottom else { return false }
            let name = said.isEmpty ? words(e, nil) ?? "" : said; if !name.isEmpty { links.append(["name": String(name.prefix(100)), "url": url.absoluteString]) }
            return false
        }
        return ["links": links, "cookies": cookies]
    }

    /// `by`: what shows the page: "return" (the address was typed before), "click" at `place`, "keys", "open" (macOS is asked to open `url` in it), "nothing".
    /// `want`: words that only the new page has. Without them the new page is there when its address is another one. `aim`: { id } or { url }.
    /// `blind`: for so many ms after the order nothing is asked, to see what the looking costs the page.
    /// `act`: { after: "start", "url", "text" or "aim", ms, do: "click" or "letters", place, n, every, focus }: `focus` also clicks into the field first, so many ms before the letters.
    static func load(_ o: [String: Any], _ pid: pid_t) -> [String: Any] {
        func number(_ from: [String: Any], _ name: String, _ usual: Double) -> Double { (from[name] as? NSNumber)?.doubleValue ?? usual }
        func point(_ v: Any?) -> CGPoint? { (v as? [Double]).flatMap { $0.count == 2 ? CGPoint(x: $0[0], y: $0[1]) : nil } }
        let app = Tree.app(pid), want = o["want"] as? String, aimed = o["aim"] as? [String: Any], act = o["act"] as? [String: Any], quiet = number(o, "quiet", 700), loose = number(o, "loose", 3000), limit = number(o, "limit", 15_000), blind = number(o, "blind", 0), foreign = act?["only"] as? Bool == true
        var from = now(), last: [String: String] = [:], events: [[Any]] = [], since: [String: Double] = [:], changed = 0.0, listening = false, urlAt = -1.0
        func tell(_ what: String, _ value: Any?) {
            let v: Any = value ?? NSNull(), s = "\(v)"; guard last[what] != s else { return }
            last[what] = s; guard listening else { return }
            let t = now() - from; changed = t; if what == "url" { urlAt = t }; if since[what] == nil, !(v is NSNull), !s.isEmpty { since[what] = t }
            if events.count < 600 { events.append([(t * 10).rounded() / 10, what, v]) }
        }
        var window: AXUIElement?, web: AXUIElement?, bars: (field: AXUIElement?, button: AXUIElement?, bottom: CGFloat) = (nil, nil, 0), webAt = -1e9, barAt = -1e9, target: AXUIElement?, loaded = false, old = "", seen = false, mark = "", wholeAt = -1e9, wholeTook = 0.0
        var cheap: [Double] = [], whole: [Double] = [], silent: [[Double]] = []

        /// What costs little: a few questions about the window, the field, the page itself and who has the cursor.
        func small() {
            let t = now()
            if let v = Look.many(app, ["AXFocusedWindow", "AXFocusedUIElement"]) {
                if let w = v[0], CFGetTypeID(w) == AXUIElementGetTypeID() { let w = w as! AXUIElement; if window.map({ !Look.same($0, w) }) ?? true { webAt = -1e9; barAt = -1e9 }; window = w }
                if let f = v[1], CFGetTypeID(f) == AXUIElementGetTypeID(), let said = Look.many(f as! AXUIElement, ["AXRole", "AXDOMIdentifier", "AXIdentifier"]) { tell("focus", [said[0], said[1] ?? said[2]].compactMap { ($0 as? String).flatMap { $0.isEmpty ? nil : $0 } }.joined(separator: " ")) }
            }
            guard let window else { return }
            tell("title", Tree.text(window, "AXTitle"))
            if bars.field == nil || bars.button == nil || Tree.read(bars.field!, "AXRole") == nil || Tree.read(bars.button!, "AXRole") == nil, now() - barAt > 120 { bars = bar(window); barAt = now() }
            if let f = bars.field { tell("field", Tree.text(f, "AXValue")) }
            if let b = bars.button, let v = Look.many(b, ["AXTitle", "AXDescription", "AXIdentifier"]) { let says = v.compactMap { $0 as? String }.first { $0.hasPrefix("Stop") || $0.hasPrefix("Reload") } ?? ""; tell("button", says.hasPrefix("Stop") ? "stop" : says.hasPrefix("Reload") ? "reload" : "other") }
            // A new page can lie in a new element while the old one still answers, so it is looked for again and again.
            if web == nil || now() - webAt > 60 { let w = Page.web(window); if let w, let old = web, !Look.same(w, old) { target = nil }; if w == nil || web == nil { tell("page", w != nil) }; web = w; webAt = now() }
            if let w = web {
                if let v = Look.many(w, ["AXURL", "AXLoaded", "AXLoadingProgress", "AXRole"]), v[3] != nil {
                    tell("url", (v[0] as? URL)?.absoluteString ?? ""); if let l = v[1] as? Bool { loaded = l; tell("loaded", l) }; if let p = (v[2] as? NSNumber)?.doubleValue, p.isFinite { tell("progress", (p * 10).rounded(.down) / 10) }
                } else { web = nil; webAt = -1e9 }
            }
            let took = now() - t; cheap.append(took); if took > 250, listening { silent.append([(t - from).rounded(), took.rounded()]) }
        }
        func arrived() -> Bool { want != nil ? seen : (since["url"] != nil && last["url"] != old && last["url"] != "") }
        /// What costs more: words, the thing that is aimed at, and the shape of everything. After a long look the next one waits as long again, so that the small ones get their turn.
        func large() {
            guard let web else { return }
            let t = now(); defer { wholeTook = now() - t; wholeAt = now(); whole.append(wholeTook); if wholeTook > 250, listening { silent.append([(t - from).rounded(), wholeTook.rounded()]) } }
            if listening, !seen, want != nil || arrived(), let words = Page.words(web, want) { seen = true; tell("text", words) }
            if listening, aimed != nil, target == nil, want == nil ? arrived() : true { target = Page.aim(web, id: aimed?["id"] as? String, url: aimed?["url"] as? String, seen: inSight) }
            place()
            let m = Look.mark([web], most: 900); if m.mark != mark { mark = m.mark; if listening { changed = now() - from } }
            tell("parts", m.n)
        }
        func inSight(_ r: CGRect) -> Bool { let p = CGPoint(x: r.midX, y: r.midY); return p.y > bars.bottom && Act.onAScreen(p) && (window.flatMap { Tree.frame($0) }.map { $0.contains(p) } ?? false) }
        func place() {
            guard let e = target else { return }
            guard let r = Tree.frame(e) else { target = nil; tell("aim", nil); return }
            tell("aim", inSight(r) ? [Look.whole(r.minX), Look.whole(r.minY), Look.whole(r.width), Look.whole(r.height)] : nil)
        }

        small(); large(); old = last["url"] ?? ""; let before = last
        var acted: [String: Any] = [:], over = act == nil, going = false; let done = DispatchSemaphore(value: 0), hand = DispatchQueue(label: "act", qos: .userInteractive)
        /// The hand takes part from its own thread, at its own moment, while this one goes on looking.
        func begin(_ act: [String: Any], at due: Double, _ spot: CGPoint?) {
            going = true; let letters = act["do"] as? String == "letters", n = Int(number(act, "n", 12)), every = number(act, "every", 40), focus = act["focus"] as? NSNumber
            let only = act["only"] as? Bool == true, aimed = target; if !only, let e = target, let spot, act["after"] as? String == "aim" { acted["under"] = Act.under(e, spot) }
            if let spot { acted["place"] = [Look.whole(spot.x), Look.whole(spot.y)] }
            hand.async {
                Hand.does {
                    Hand.wait(until: due)
                    // `only`: on somebody else's page nothing but the thing itself is clicked. If something lies over it, the click stays away.
                    if only { let what = aimed.flatMap { e in spot.map { Act.under(e, $0) } } ?? "nothing"; acted["under"] = what; if what != "itself", what != "a part of it" { acted["held"] = true; return } }
                    if !letters { if let spot { let c = Hands.click(spot, hold: 40); acted["click"] = [c.down - from, c.up - from] }; return }
                    if let focus, let spot { let c = Hands.click(spot, hold: 40); acted["click"] = [c.down - from, c.up - from]; Hand.wait(until: c.up + focus.doubleValue) }
                    let t = Hands.letters(n, every: every, hold: 8); acted["letters"] = t.map { (($0 - from) * 10).rounded() / 10 }
                }
                done.signal()
            }
        }
        listening = true
        switch o["by"] as? String ?? "nothing" {
        case "return": from = Hands.key(36).down
        case "click": guard let p = point(o["place"]) else { return ["error": "no place to click"] }; from = Hands.click(p, hold: 40).up
        case "keys": guard let at = Act.chord(o["keys"] as? String ?? "")["at"] as? Double else { return ["error": "no such keys"] }; from = at
        case "open":
            guard let url = (o["url"] as? String).flatMap({ URL(string: $0) }), let safari = NSRunningApplication(processIdentifier: pid)?.bundleURL else { return ["error": "could not be opened"] }
            from = now(); let set = NSWorkspace.OpenConfiguration(); set.activates = true; NSWorkspace.shared.open([url], withApplicationAt: safari, configuration: set, completionHandler: nil)
        default: from = now()
        }
        let end = from + limit; var still = false
        if let act, act["after"] as? String == "start" { begin(act, at: from + number(act, "ms", 0), point(act["place"])) }
        while now() < end {
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.0005))
            if now() - from < blind { rest(20); continue }
            small(); place(); if now() - wholeAt > max(20, wholeTook) { large() }
            if let act, !going, let after = act["after"] as? String, let t = since[after], after != "aim" || last["aim"] != "<null>" {
                let spot = point(act["place"]) ?? target.flatMap { Act.middle($0) }; begin(act, at: from + t + number(act, "ms", 0), spot)
            }
            if going, !over, done.wait(timeout: .now()) == .success { over = true; changed = max(changed, now() - from) }
            let t = now() - from - changed
            // On somebody else's page only the new address says that the click arrived, and that can take longer than a page takes to be quiet.
            let hoping = foreign && over && ((acted["click"] as? [Double]).map { urlAt < $0[0] } ?? false)
            // A page that never ends to load can stand still all the same: then it gets more time to change its mind. Something that never came is waited for as long.
            if arrived(), over || !going, t > (loaded && (act == nil || over) && (aimed == nil || since["aim"] != nil) && !hoping ? quiet : loose) { still = true; break }
            rest(2)
        }
        if going, !over { _ = done.wait(timeout: .now() + 3) }
        func share(_ all: [Double]) -> [String: Any] { let s = all.sorted(); return s.isEmpty ? [:] : ["n": s.count, "mid": (s[s.count / 2] * 10).rounded() / 10, "worst": (s.last! * 10).rounded() / 10] }
        return ["at": from, "before": before, "events": events, "changed": changed, "stands": still, "arrived": arrived(), "look": ["small": share(cheap), "large": share(whole)], "silent": Array(silent.prefix(40)), "acted": acted]
    }
}
