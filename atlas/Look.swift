import AppKit

/// Reads what the accessibility tree says and gives it back as it is. What is worth writing down, what a thing is called and what is new is decided in shape.js, where it can be tested.
enum Look {
    static let empty = AXCopyMultipleAttributeOptions(rawValue: 0)
    /// Many things about one element in one question: it is the questions that take the time. nil: the element is gone or doesn't answer.
    static func many(_ e: AXUIElement, _ names: [String]) -> [AnyObject?]? {
        var got: CFArray?
        guard AXUIElementCopyMultipleAttributeValues(e, names as CFArray, empty, &got) == .success, let list = got as [AnyObject]?, list.count == names.count else { return nil }
        return list.map { v in
            // What an element doesn't have comes as an error in the place of the value.
            if v is NSNull || (CFGetTypeID(v) == AXValueGetTypeID() && AXValueGetType(v as! AXValue) == .axError) { return nil }
            return v
        }
    }
    /// A value as something that can be written down. Text up to 400 letters.
    static func plain(_ v: AnyObject?) -> Any? {
        guard let v else { return nil }
        if CFGetTypeID(v) == CFBooleanGetTypeID() { return CFBooleanGetValue((v as! CFBoolean)) }
        if CFGetTypeID(v) == AXUIElementGetTypeID() { let e = v as! AXUIElement; return [Tree.text(e, "AXTitle"), Tree.text(e, "AXDescription"), Tree.text(e, "AXValue")].first { !$0.isEmpty }.map { String($0.prefix(400)) } }
        if let s = v as? String { return String(s.prefix(400)) }
        if let n = v as? NSNumber { return n.doubleValue.isFinite ? n : nil }
        if let u = v as? URL { return u.absoluteString }
        if let s = v as? NSAttributedString { return String(s.string.prefix(400)) }
        if let d = v as? Date { return ISO8601DateFormatter().string(from: d) }
        return nil
    }
    static func whole(_ x: CGFloat) -> Int { x.isFinite ? Int(max(-99_999, min(99_999, x)).rounded()) : 0 }
    static func place(_ p: AnyObject?, _ s: AnyObject?) -> CGRect? {
        guard let p, let s, CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
        var o = CGPoint.zero, z = CGSize.zero
        guard AXValueGetValue(p as! AXValue, .cgPoint, &o), AXValueGetValue(s as! AXValue, .cgSize, &z) else { return nil }
        return CGRect(origin: o, size: z)
    }
    static func kids(_ v: AnyObject?) -> [AXUIElement] { v as? [AXUIElement] ?? [] }
    static func same(_ a: AXUIElement, _ b: AXUIElement) -> Bool { CFEqual(a, b) }

    // MARK: Where to begin
    /// Menus that are open now, whoever holds them: a window on the layer of menus lies there, and the element in its middle belongs to the menu.
    static func menuWindows() -> [CGRect] {
        (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []).compactMap { w in
            guard w[kCGWindowLayer as String] as? Int == Int(CGWindowLevelForKey(.popUpMenuWindow)), let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b), r.width > 20, r.height > 10 else { return nil }
            return r
        }
    }
    static func at(_ p: CGPoint) -> AXUIElement? { var hit: AXUIElement?; return AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(p.x), Float(p.y), &hit) == .success ? hit : nil }
    static func above(_ e: AXUIElement) -> AXUIElement? { Tree.read(e, "AXParent").flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil } }
    static func openMenus() -> [AXUIElement] {
        menuWindows().compactMap { r in
            var e = at(CGPoint(x: r.midX, y: r.midY)), menu: AXUIElement?
            for _ in 0..<12 { guard let one = e else { break }; if Tree.text(one, "AXRole") == "AXMenu" { menu = one; break }; e = above(one) }
            return menu
        }
    }
    /// `of`: which part of an app. "AXWindows" also takes the window with the cursor and what else hangs on the app but its menu bar, because panels are often missing in the list of windows.
    static func tops(_ roots: [[String: Any]]) -> [AXUIElement] {
        var out: [AXUIElement] = []
        func add(_ e: AXUIElement) { if !out.contains(where: { same($0, e) }) { out.append(e) } }
        for r in roots {
            let of = r["of"] as? String ?? "AXWindows"
            if of == "menus" { openMenus().forEach(add); continue }
            guard let pid = r["pid"] as? Int else { continue }
            let a = Tree.app(pid_t(pid))
            for name in of == "AXWindows" ? ["AXWindows", "AXFocusedWindow", "AXChildren"] : [of] {
                guard let got = Tree.read(a, name) else { continue }
                let list = CFGetTypeID(got) == AXUIElementGetTypeID() ? [got as! AXUIElement] : kids(got)
                for e in list where of != "AXWindows" || name == "AXWindows" || !["AXMenuBar", "AXFunctionRowTopLevelElement"].contains(Tree.text(e, "AXRole")) { add(e) }
            }
        }
        return out
    }

    // MARK: Everything about everything
    static let asked = ["AXRole", "AXSubrole", "AXTitle", "AXDescription", "AXValue", "AXPlaceholderValue", "AXHelp", "AXIdentifier", "AXPosition", "AXSize", "AXEnabled", "AXFocused", "AXSelected", "AXExpanded", "AXDisclosing", "AXTitleUIElement", "AXDOMIdentifier", "AXChildren", "AXModal", "AXMain"]
    static let said = ["role", "sub", "title", "says", "value", "hint", "help", "id", "", "", "on", "focus", "chosen", "open", "shows", "label", "dom", "", "modal", "main"]
    /// The elements of the last reading, by their number. A click names one of them.
    static var refs: [AXUIElement] = []
    /// Reads from the top down, one branch after the other, at most `most` elements, `each` below one, and so many ms. What was left out is said in `cut` and in `kids`.
    static func read(_ tops: [AXUIElement], most: Int, each: Int, limit: Double) -> [String: Any] {
        let from = now(), end = from + limit; var lines: [[String: Any]] = [], seen: [Int: [AXUIElement]] = [:], cut: String?
        refs = []
        func go(_ e: AXUIElement, _ up: Int, _ level: Int) {
            if lines.count >= most { cut = cut ?? "number"; return }
            if now() > end { cut = cut ?? "time"; return }
            // The same element can hang in two places, as a cell does below its row and its column.
            let key = Int(bitPattern: CFHash(e)); if seen[key]?.contains(where: { same($0, e) }) == true { return }
            seen[key, default: []].append(e)
            guard let v = many(e, asked) else { return }
            let me = lines.count; var line: [String: Any] = ["up": up, "level": level]
            for (i, name) in said.enumerated() where !name.isEmpty { if let one = plain(v[i]) { line[name] = one } }
            if line["sub"] as? String == "AXSecureTextField" { line["value"] = nil }
            if let s = v[4] as? String, s.utf16.count > 400 { line["letters"] = s.count }
            if let r = place(v[8], v[9]) { line["at"] = [whole(r.minX), whole(r.minY)]; line["size"] = [whole(r.width), whole(r.height)] }
            var names: CFArray?; if AXUIElementCopyActionNames(e, &names) == .success, let does = names as? [String], !does.isEmpty { line["does"] = does }
            let below = kids(v[17]); if !below.isEmpty { line["kids"] = below.count }
            lines.append(line); refs.append(e)
            // Columns say the same cells again, and below a scroll bar are only its own arrows.
            guard level < 200, !["AXColumn", "AXScrollBar"].contains(line["role"] as? String ?? "") else { return }
            for one in below.prefix(each) { go(one, me, level + 1) }
        }
        for top in tops { go(top, -1, 0) }
        return ["elements": lines, "cut": cut ?? NSNull(), "ms": now() - from]
    }

    // MARK: Since when does it stand still?
    /// The shape of the tree as one number: which parts there are and where, not what they say, so that a clock can stand still, too. `n`: how many parts were looked at.
    /// `values`: also what they say, whether they are chosen, open or gray.
    static let worth = ["AXValue", "AXTitle", "AXSelected", "AXExpanded", "AXDisclosing", "AXEnabled"]
    static func mark(_ tops: [AXUIElement], most: Int = 700, values: Bool = false) -> (mark: String, n: Int) {
        var line = tops, i = 0, sum = Hasher(); let names = ["AXRole", "AXPosition", "AXSize", "AXChildren"] + (values ? worth : [])
        while i < line.count, i < most {
            if let v = many(line[i], names) {
                let role = v[0] as? String ?? ""; sum.combine(role)
                for one in v.dropFirst(4) { sum.combine(plain(one).map { "\($0)" } ?? "") }
                if let r = place(v[1], v[2]) { sum.combine(whole(r.minX)); sum.combine(whole(r.minY)); sum.combine(whole(r.width)); sum.combine(whole(r.height)) }
                if !["AXColumn", "AXScrollBar"].contains(role), line.count < most { line += kids(v[3]) }
            }
            i += 1
        }
        return (String(sum.finalize()), i)
    }
    /// Looks again and again. `first`: how long after `from` it was no longer as `before`; `still`: how long after `from` the last change was seen, when nothing came for `quiet` ms after it. `look`: how long one look took; both can be too long by one.
    /// When nothing changes at all it waits `patience` ms for a beginning, and in any case it looks for `least` ms.
    static func settle(_ roots: [[String: Any]], from: Double, before: String?, quiet: Double, patience: Double, least: Double, limit: Double, values: Bool = false) -> [String: Any] {
        let end = now() + limit; var last = "", since = now(), first: Double?, n = 0, looks = 0, spent = 0.0, still = false
        while true {
            let t = now(), got = mark(tops(roots), values: values); spent += now() - t; looks += 1; n = got.n
            if n > 0, first == nil, got.mark != before { first = now() }
            if got.mark != last { last = got.mark; since = now() } else if n > 0, now() - since >= quiet, now() - from >= least, first != nil || now() - from > patience { still = true; break }
            if now() > end { break }
            rest(15)
        }
        return ["first": first.map { $0 - from } ?? NSNull(), "still": still && first != nil ? since - from : NSNull(), "stands": still, "look": spent / Double(looks), "parts": n, "mark": last]
    }

    // MARK: Menus, without opening them
    static let inMenu = ["AXRole", "AXTitle", "AXEnabled", "AXMenuItemCmdChar", "AXMenuItemCmdModifiers", "AXMenuItemCmdVirtualKey", "AXMenuItemMarkChar", "AXChildren", "AXIdentifier"]
    static var items: [AXUIElement] = []
    static func menus(_ pid: pid_t, apple: Bool, limit: Double) -> [String: Any] {
        let from = now(), end = from + limit; var lines: [[String: Any]] = [], cut = false; items = []
        func go(_ e: AXUIElement, _ path: [String]) {
            guard let v = many(e, inMenu) else { return }
            if lines.count >= 1200 || now() > end { cut = true; return }
            let title = v[1] as? String ?? "", below = kids(v[7])
            var path = path
            if v[0] as? String != "AXMenu" {
                path.append(title)
                var line: [String: Any] = ["path": path, "ref": items.count]; items.append(e)
                for (i, name) in [(2, "on"), (3, "char"), (4, "with"), (5, "code"), (6, "mark"), (8, "id")] { if let one = plain(v[i]) { line[name] = one } }
                if !below.isEmpty { line["more"] = true }
                lines.append(line)
            }
            if path.count < 5 { for one in below { go(one, path) } }
        }
        guard let bar = Tree.read(Tree.app(pid), "AXMenuBar"), CFGetTypeID(bar) == AXUIElementGetTypeID() else { return ["menus": lines, "cut": false, "ms": now() - from] }
        for one in Tree.children(bar as! AXUIElement).dropFirst(apple ? 0 : 1) { go(one, []) }
        return ["menus": lines, "cut": cut, "ms": now() - from]
    }
}

/// Everything that lies on the screen, from the front to the back: whose it is, on which layer, and where. No titles.
func onScreen() -> [[String: Any]] {
    (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []).compactMap { w in
        guard let owner = w[kCGWindowOwnerName as String] as? String, let pid = w[kCGWindowOwnerPID as String] as? Int, let layer = w[kCGWindowLayer as String] as? Int,
              let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b), (w[kCGWindowAlpha as String] as? Double ?? 1) > 0 else { return nil }
        return ["owner": owner, "pid": pid, "layer": layer, "at": [Look.whole(r.minX), Look.whole(r.minY)], "size": [Look.whole(r.width), Look.whole(r.height)]]
    }
}
/// A small picture of a place on the screen, or of all of it.
func picture(_ file: String, _ place: CGRect, wide: Int) -> [String: Any] {
    guard Pixels.allowed else { return ["error": "no right to see the screen"] }
    // 1: everything on the screen, 16: one dot a point.
    guard let image = Pixels.take?(place, 1, 0, 16)?.takeRetainedValue(), image.width > 0, image.height > 0 else { return ["error": "macOS gave no picture"] }
    let share = min(1, Double(wide) / Double(image.width)), w = max(1, Int(Double(image.width) * share)), h = max(1, Int(Double(image.height) * share))
    guard let board = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return ["error": "no room for the picture"] }
    board.interpolationQuality = .high; board.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    guard let small = board.makeImage(), let data = NSBitmapImageRep(cgImage: small).representation(using: .jpeg, properties: [.compressionFactor: 0.6]) else { return ["error": "the picture could not be made smaller"] }
    do { try data.write(to: URL(fileURLWithPath: file)) } catch { return ["error": "the picture could not be written"] }
    return ["size": [w, h], "bytes": data.count]
}
