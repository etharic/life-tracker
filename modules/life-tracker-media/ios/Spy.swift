import ObjectiveC
import UIKit

/// Simulator check only (`-LTTyped 3`): what changes a one-line field besides the keyboard, and who asked for it.
enum Spy {
  static let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("spy.txt")
  static var on = false
  static func note(_ what: String, _ f: UITextField) {
    let who = Thread.callStackSymbols.dropFirst(3).prefix(14).map { s -> String in
      let p = s.split(separator: " ", omittingEmptySubsequences: true); return p.dropFirst(3).prefix(6).joined(separator: " ")
    }.joined(separator: " < ")
    let at = f.selectedTextRange.map { f.offset(from: f.beginningOfDocument, to: $0.start) } ?? -1
    let line = String(format: "%.3f ", Date().timeIntervalSince1970.truncatingRemainder(dividingBy: 1000)) + "\(what) [\(f.text ?? "")] at \(at) :: \(who)\n"
    if let h = try? FileHandle(forWritingTo: file) { h.seekToEndOfFile(); h.write(Data(line.utf8)); try? h.close() } else { try? Data(line.utf8).write(to: file) }
  }
  static func start() {
    guard !on, UserDefaults.standard.string(forKey: "LTTyped") == "3", let c: AnyClass = NSClassFromString("RCTUITextField") else { return }
    on = true
    for name in ["setAttributedText:", "setText:", "setTypingAttributes:", "setDefaultTextAttributes:", "setSelectedTextRange:", "setMarkedText:selectedRange:", "setFrame:", "insertText:", "replaceRange:withText:"] {
      let sel = NSSelectorFromString(name)
      guard let m = class_getInstanceMethod(c, sel) else { continue }
      let old = method_getImplementation(m)
      let types = method_getTypeEncoding(m)
      let imp: IMP
      if name == "setFrame:" {
        typealias F = @convention(c) (UITextField, Selector, CGRect) -> Void
        let call = unsafeBitCast(old, to: F.self)
        let b: @convention(block) (UITextField, CGRect) -> Void = { f, r in if f.frame != r { note(name, f) }; call(f, sel, r) }
        imp = imp_implementationWithBlock(b)
      } else if name.filter({ $0 == ":" }).count == 1 {
        typealias F = @convention(c) (UITextField, Selector, AnyObject?) -> Void
        let call = unsafeBitCast(old, to: F.self)
        let b: @convention(block) (UITextField, AnyObject?) -> Void = { f, x in note(name, f); call(f, sel, x); if name != "setTypingAttributes:" { note("  after", f) } }
        imp = imp_implementationWithBlock(b)
      } else if name.hasPrefix("replaceRange") {
        typealias F = @convention(c) (UITextField, Selector, AnyObject?, AnyObject?) -> Void
        let call = unsafeBitCast(old, to: F.self)
        let b: @convention(block) (UITextField, AnyObject?, AnyObject?) -> Void = { f, x, y in note(name, f); call(f, sel, x, y) }
        imp = imp_implementationWithBlock(b)
      } else {
        typealias F = @convention(c) (UITextField, Selector, AnyObject?, NSRange) -> Void
        let call = unsafeBitCast(old, to: F.self)
        let b: @convention(block) (UITextField, AnyObject?, NSRange) -> Void = { f, x, r in note(name, f); call(f, sel, x, r) }
        imp = imp_implementationWithBlock(b)
      }
      // Its own copy where the class only inherits it, so nothing else is touched.
      if !class_addMethod(c, sel, imp, types) { method_setImplementation(class_getInstanceMethod(c, sel)!, imp) }
    }
  }
}
