import ObjectiveC
import UIKit

/// While somebody writes, React Native can put the very same text into the field again, only for its styling, and then
/// puts the cursor back where it was before that. Right after the app starts this takes a moment, and the letters
/// written meanwhile ended up behind the cursor ("We plants on day ater th"). A field that is being written in and
/// already holds this text is therefore left alone; its styling comes from what the field writes with.
enum Cursor {
  private static var done = false
  static func keep() {
    guard !done else { return }
    done = true
    leave("RCTUITextField") { ($0 as? UITextField)?.attributedText?.string }
    leave("RCTUITextView") { ($0 as? UITextView)?.attributedText?.string }
  }
  private static func leave(_ name: String, _ holds: @escaping (UIView) -> String?) {
    let sel = #selector(setter: UITextField.attributedText)
    guard let c: AnyClass = NSClassFromString(name), let m = class_getInstanceMethod(c, sel) else { return }
    typealias Set = @convention(c) (UIView, Selector, NSAttributedString?) -> Void
    let old = unsafeBitCast(method_getImplementation(m), to: Set.self)
    let new: @convention(block) (UIView, NSAttributedString?) -> Void = { field, text in
      if field.isFirstResponder, let text, text.length > 0, holds(field) == text.string { return }
      old(field, sel, text)
    }
    let imp = imp_implementationWithBlock(new)
    // Its own copy where the class only inherits it, so no other field on the phone is touched.
    if !class_addMethod(c, sel, imp, method_getTypeEncoding(m)) { method_setImplementation(m, imp) }
  }
}
