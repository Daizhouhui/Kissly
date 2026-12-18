import ExpoModulesCore
import Foundation
import MLKitTranslate

public class SystemTranslateModule: Module {
  /// ML Kit Translate's supported base codes. Keeping the check here as well
  /// as in JS prevents a malformed synced setting from reaching the native
  /// enum and failing with an opaque platform error.
  private static let supportedLanguageCodes: Set<String> = [
    "af", "ar", "be", "bg", "bn", "ca", "cs", "cy", "da", "de",
    "el", "en", "eo", "es", "et", "fa", "fi", "fr", "ga", "gl",
    "gu", "he", "hi", "hr", "ht", "hu", "id", "is", "it", "ja",
    "ka", "kn", "ko", "lt", "lv", "mk", "mr", "ms", "mt", "nl",
    "no", "pl", "pt", "ro", "ru", "sk", "sl", "sq", "sv", "sw",
    "ta", "te", "th", "tl", "tr", "uk", "ur", "vi", "zh",
  ]

  private static let languageAliases: [String: String] = [
    "iw": "he",
    "in": "id",
    "ji": "yi",
    "jw": "jv",
    "fil": "tl",
    "nb": "no",
    "nn": "no",
    "cmn": "zh",
  ]

  private func normalizeLanguage(_ tag: String, field: String) throws -> TranslateLanguage {
    let normalized = tag.trimmingCharacters(in: .whitespacesAndNewlines)
      .replacingOccurrences(of: "_", with: "-")
    if normalized.isEmpty || normalized.lowercased() == "auto" {
      throw NSError(
        domain: "KisslySystemTranslate",
        code: 1,
        userInfo: [
          NSLocalizedDescriptionKey:
            "系统翻译需要明确的\(field)语言，不能使用 auto 或空值。"
        ]
      )
    }
    // ML Kit's iOS header exposes TranslateLanguage as an NSString-backed
    // typed enum and does not provide the `fromLanguageTag` helper shown in
    // some online docs. It expects the base ISO-639 code (e.g. `en`, `zh`).
    let base = normalized.split(separator: "-").first.map(String.init) ?? normalized
    let canonical = Self.languageAliases[base.lowercased()] ?? base.lowercased()
    guard Self.supportedLanguageCodes.contains(canonical) else {
      throw NSError(
        domain: "KisslySystemTranslate",
        code: 2,
        userInfo: [
          NSLocalizedDescriptionKey:
            "系统翻译不支持\(field)语言“\(tag)”，请改用微软/谷歌，或在设置中选择系统翻译支持的语言。"
        ]
      )
    }
    return TranslateLanguage(rawValue: canonical)
  }

  private func makeTranslator(from: String, to: String) throws -> Translator {
    let source = try normalizeLanguage(from, field: "源")
    let target = try normalizeLanguage(to, field: "目标")
    return Translator.translator(
      options: TranslatorOptions(sourceLanguage: source, targetLanguage: target)
    )
  }

  private func translateSequentially(
    _ translator: Translator,
    _ texts: [String],
    _ index: Int,
    _ output: [String],
    _ isCancelled: @escaping () -> Bool,
    _ completion: @escaping (Result<[String], Error>) -> Void
  ) {
    if isCancelled() { return }
    if index >= texts.count {
      completion(.success(output))
      return
    }
    let text = texts[index]
    if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      var next = output
      next.append(text)
      translateSequentially(translator, texts, index + 1, next, isCancelled, completion)
      return
    }
    translator.translate(text) { translated, error in
      if isCancelled() { return }
      if let error = error {
        completion(.failure(error))
        return
      }
      var next = output
      next.append(translated ?? text)
      self.translateSequentially(
        translator,
        texts,
        index + 1,
        next,
        isCancelled,
        completion
      )
    }
  }

  public func definition() -> ModuleDefinition {
    Name("KisslySystemTranslate")

    AsyncFunction("isAvailable") { true }

    AsyncFunction("prepare") { (from: String, to: String, promise: Promise) in
      do {
        let translator = try self.makeTranslator(from: from, to: to)
        translator.downloadModelIfNeeded { error in
          translator.close()
          if let error = error {
            promise.reject("ERR_SYSTEM_MODEL", error.localizedDescription)
          } else {
            promise.resolve(true)
          }
        }
      } catch {
        promise.reject("ERR_SYSTEM_LANGUAGE", error.localizedDescription)
      }
    }

    AsyncFunction("translate") { (texts: [String], from: String, to: String, timeoutMs: Double, promise: Promise) in
      do {
        let source = try self.normalizeLanguage(from, field: "源")
        let target = try self.normalizeLanguage(to, field: "目标")
        if source == target {
          promise.resolve(texts)
          return
        }
        let translator = try self.makeTranslator(from: from, to: to)
        // The explicit prepare call owns downloading the model. Auto fallback
        // must fail fast instead of silently pulling a large language pack.
        let lock = NSLock()
        var settled = false
        var cancelled = false
        let finish: (Result<[String], Error>) -> Void = { result in
          lock.lock()
          if settled {
            lock.unlock()
            return
          }
          settled = true
          lock.unlock()
          translator.close()
          switch result {
          case .success(let translated):
            promise.resolve(translated)
          case .failure(let error):
            promise.reject("ERR_SYSTEM_TRANSLATE", error.localizedDescription)
          }
        }
        let timer = DispatchWorkItem {
          lock.lock()
          if settled {
            lock.unlock()
            return
          }
          cancelled = true
          settled = true
          lock.unlock()
          translator.close()
          promise.reject("ERR_SYSTEM_TRANSLATE_TIMEOUT", "系统翻译超时")
        }
        DispatchQueue.global().asyncAfter(
          deadline: .now() + max(0.001, timeoutMs / 1000.0),
          execute: timer
        )
        self.translateSequentially(translator, texts, 0, [], {
          lock.lock()
          let done = cancelled || settled
          lock.unlock()
          return done
        }) { result in
          timer.cancel()
          finish(result)
        }
      } catch {
        promise.reject("ERR_SYSTEM_LANGUAGE", error.localizedDescription)
      }
    }
  }
}
