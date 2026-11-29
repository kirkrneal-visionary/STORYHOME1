import Foundation

/// Pure finance math — mirrors web `src/lib/finance.ts` (My Tools). No API.
enum ProFinanceMath {
  static func roundCentsExact(_ value: Double) -> Double {
    (value * 100 + Double.ulpOfOne).rounded() / 100
  }

  static func monthlyMortgagePayment(
    principal: Double,
    annualRatePct: Double,
    termYears: Double
  ) -> Double {
    guard principal > 0, termYears > 0 else { return 0 }
    let n = (termYears * 12).rounded()
    let r = annualRatePct / 100 / 12
    if r == 0 { return principal / n }
    let growth = pow(1 + r, n)
    return (principal * r * growth) / (growth - 1)
  }

  struct AmortizationInput {
    var homePrice: Double
    var downPayment: Double
    var annualRatePct: Double
    var termYears: Double
    var annualPropertyTax: Double = 0
    var annualHomeInsurance: Double = 0
    var monthlyHoa: Double = 0
    var annualPmiPct: Double = 0
  }

  struct AmortizationYearRow: Identifiable {
    var id: Int { year }
    let year: Int
    let interestPaid: Double
    let principalPaid: Double
    let endingBalance: Double
  }

  struct AmortizationResult {
    let loanAmount: Double
    let monthlyPrincipalInterest: Double
    let monthlyPropertyTax: Double
    let monthlyHomeInsurance: Double
    let monthlyHoa: Double
    let monthlyPmi: Double
    let monthlyTotal: Double
    let numberOfPayments: Int
    let totalInterest: Double
    let totalPrincipal: Double
    let totalOfPayments: Double
    let schedule: [AmortizationYearRow]
  }

  static func computeAmortization(_ input: AmortizationInput) -> AmortizationResult {
    let homePrice = max(input.homePrice, 0)
    let downPayment = min(max(input.downPayment, 0), homePrice)
    let loanAmount = roundCentsExact(homePrice - downPayment)
    let n = max(Int((input.termYears * 12).rounded()), 0)
    let r = input.annualRatePct / 100 / 12

    let monthlyPI = roundCentsExact(
      monthlyMortgagePayment(
        principal: loanAmount,
        annualRatePct: input.annualRatePct,
        termYears: input.termYears
      )
    )
    let monthlyTax = roundCentsExact(input.annualPropertyTax / 12)
    let monthlyIns = roundCentsExact(input.annualHomeInsurance / 12)
    let monthlyHoa = roundCentsExact(input.monthlyHoa)

    let equityRatio = homePrice > 0 ? downPayment / homePrice : 1
    let monthlyPmi: Double
    if equityRatio < 0.2, input.annualPmiPct > 0, loanAmount > 0 {
      monthlyPmi = roundCentsExact(loanAmount * (input.annualPmiPct / 100) / 12)
    } else {
      monthlyPmi = 0
    }

    var balance = loanAmount
    var totalInterest = 0.0
    var yearInterest = 0.0
    var yearPrincipal = 0.0
    var schedule: [AmortizationYearRow] = []
    var year = 1

    for month in 1...max(n, 0) {
      let interest = roundCentsExact(balance * r)
      var principal = roundCentsExact(monthlyPI - interest)
      if principal > balance { principal = balance }
      balance = roundCentsExact(balance - principal)
      totalInterest += interest
      yearInterest += interest
      yearPrincipal += principal

      if month % 12 == 0 || month == n {
        schedule.append(
          AmortizationYearRow(
            year: year,
            interestPaid: roundCentsExact(yearInterest),
            principalPaid: roundCentsExact(yearPrincipal),
            endingBalance: max(balance, 0)
          )
        )
        year += 1
        yearInterest = 0
        yearPrincipal = 0
      }
      if balance <= 0 { break }
    }

    let monthlyTotal = roundCentsExact(
      monthlyPI + monthlyTax + monthlyIns + monthlyHoa + monthlyPmi
    )

    return AmortizationResult(
      loanAmount: loanAmount,
      monthlyPrincipalInterest: monthlyPI,
      monthlyPropertyTax: monthlyTax,
      monthlyHomeInsurance: monthlyIns,
      monthlyHoa: monthlyHoa,
      monthlyPmi: monthlyPmi,
      monthlyTotal: monthlyTotal,
      numberOfPayments: n,
      totalInterest: roundCentsExact(totalInterest),
      totalPrincipal: loanAmount,
      totalOfPayments: roundCentsExact(totalInterest + loanAmount),
      schedule: schedule
    )
  }

  struct CapRateInput {
    var purchasePrice: Double
    var monthlyRent: Double
    var otherMonthlyIncome: Double = 0
    var vacancyRatePct: Double = 0
    var annualPropertyTax: Double = 0
    var annualInsurance: Double = 0
    var annualMaintenance: Double = 0
    var managementFeePct: Double = 0
    var annualHoa: Double = 0
    var annualUtilities: Double = 0
    var annualOtherExpenses: Double = 0
  }

  struct CapRateResult {
    let grossScheduledIncome: Double
    let vacancyLoss: Double
    let effectiveGrossIncome: Double
    let managementFee: Double
    let totalOperatingExpenses: Double
    let netOperatingIncome: Double
    let monthlyNoi: Double
    let capRatePct: Double
  }

  static func computeCapRate(_ input: CapRateInput) -> CapRateResult {
    let monthlyRent = max(input.monthlyRent, 0)
    let other = max(input.otherMonthlyIncome, 0)
    let gsi = roundCentsExact((monthlyRent + other) * 12)
    let vacPct = min(max(input.vacancyRatePct, 0), 100)
    let vacancyLoss = roundCentsExact(gsi * vacPct / 100)
    let egi = roundCentsExact(gsi - vacancyLoss)
    let mgmtPct = min(max(input.managementFeePct, 0), 100)
    let managementFee = roundCentsExact(egi * mgmtPct / 100)
    let opex = roundCentsExact(
      input.annualPropertyTax
        + input.annualInsurance
        + input.annualMaintenance
        + managementFee
        + input.annualHoa
        + input.annualUtilities
        + input.annualOtherExpenses
    )
    let noi = roundCentsExact(egi - opex)
    let price = max(input.purchasePrice, 0)
    let cap = price > 0 ? ((noi / price) * 100 * 10_000).rounded() / 10_000 : 0
    return CapRateResult(
      grossScheduledIncome: gsi,
      vacancyLoss: vacancyLoss,
      effectiveGrossIncome: egi,
      managementFee: managementFee,
      totalOperatingExpenses: opex,
      netOperatingIncome: noi,
      monthlyNoi: roundCentsExact(noi / 12),
      capRatePct: cap
    )
  }
}

/// MLS “Key: Value” paste parser — mirrors web `parseMlsPaste` (not a live MLS feed).
enum MlsPasteParser {
  struct Draft: Equatable {
    var mlsNumber = ""
    var streetAddress = ""
    var city = ""
    var countyName = ""
    var state = "TX"
    var zip = ""
    var price: Double = 0
    var propertyType = ""
    var status = "Active"
    var beds: Double = 0
    var baths: Double = 0
    var sqft: Double = 0
    var acres: Double = 0
    var yearBuilt: Int = 0
    var description = ""
    var brokerageName = ""
    var listingAgentName = ""
    var listingAgentLicense = ""
    var cadPropId = ""
    var source = "mls-import"
  }

  private static let aliases: [String: String] = [
    "mls": "mlsNumber", "mls#": "mlsNumber", "mls #": "mlsNumber", "mls number": "mlsNumber",
    "address": "streetAddress", "street address": "streetAddress", "street": "streetAddress",
    "city": "city", "county": "countyName", "state": "state",
    "zip": "zip", "zip code": "zip", "postal code": "zip",
    "price": "price", "list price": "price",
    "property type": "propertyType", "type": "propertyType",
    "status": "status",
    "beds": "beds", "bedrooms": "beds", "br": "beds",
    "baths": "baths", "bathrooms": "baths", "ba": "baths",
    "sqft": "sqft", "sq ft": "sqft", "square feet": "sqft", "living area": "sqft",
    "acres": "acres", "lot size": "acres",
    "year built": "yearBuilt", "yr built": "yearBuilt",
    "brokerage": "brokerageName", "broker": "brokerageName", "office": "brokerageName",
    "agent": "listingAgentName", "listing agent": "listingAgentName",
    "license": "listingAgentLicense", "license #": "listingAgentLicense", "license number": "listingAgentLicense",
    "description": "description", "remarks": "description", "public remarks": "description",
  ]

  private static let cityZip: [String: String] = [
    "Livingston": "77351", "Huntsville": "77320", "Lufkin": "75901",
    "Woodville": "75979", "Groveton": "75845", "Liberty": "77575",
    "Coldspring": "77331", "Cleveland": "77327", "Diboll": "75941",
  ]

  static func parse(_ text: String) -> Draft {
    var draft = Draft()
    for line in text.split(whereSeparator: \.isNewline) {
      let raw = String(line)
      guard let idx = raw.firstIndex(of: ":") else { continue }
      let label = raw[..<idx].trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
      let value = raw[raw.index(after: idx)...].trimmingCharacters(in: .whitespacesAndNewlines)
      guard !value.isEmpty, let key = aliases[label] else { continue }
      switch key {
      case "mlsNumber": draft.mlsNumber = value
      case "streetAddress": draft.streetAddress = value
      case "city": draft.city = value
      case "countyName": draft.countyName = value
      case "state": draft.state = value
      case "zip": draft.zip = value
      case "price": draft.price = toNumber(value)
      case "propertyType": draft.propertyType = normalizePropertyType(value)
      case "status": draft.status = value
      case "beds": draft.beds = toNumber(value)
      case "baths": draft.baths = toNumber(value)
      case "sqft": draft.sqft = toNumber(value)
      case "acres": draft.acres = toNumber(value)
      case "yearBuilt": draft.yearBuilt = Int(toNumber(value))
      case "description": draft.description = value
      case "brokerageName": draft.brokerageName = value
      case "listingAgentName": draft.listingAgentName = value
      case "listingAgentLicense": draft.listingAgentLicense = value
      default: break
      }
    }
    if draft.zip.isEmpty, let zip = cityZip[draft.city] {
      draft.zip = zip
    }
    return draft
  }

  private static func toNumber(_ raw: String) -> Double {
    let cleaned = raw.replacingOccurrences(of: "[$,\\s]", with: "", options: .regularExpression)
    return Double(cleaned) ?? 0
  }

  private static func normalizePropertyType(_ raw: String) -> String {
    let cleaned = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    let known = [
      "Single Family", "Multi-Family", "Condo", "Townhome", "Land",
      "Mobile / Manufactured", "Commercial", "Farm / Ranch",
    ]
    if let found = known.first(where: { $0.lowercased() == cleaned }) {
      return found
    }
    if cleaned.contains("mobile") || cleaned.contains("manufactured") || cleaned == "mh" {
      return "Mobile / Manufactured"
    }
    return raw
  }
}
