package ledger

import (
	"slices"
	"strings"
)

var currencies = []Currency{
	{Code: "AED", Name: "United Arab Emirates Dirham", Symbol: "د.إ"},
	{Code: "AFN", Name: "Afghan Afghani", Symbol: "؋"},
	{Code: "ALL", Name: "Albanian Lek", Symbol: "L"},
	{Code: "AMD", Name: "Armenian Dram", Symbol: "֏"},
	{Code: "ANG", Name: "Netherlands Antillean Guilder", Symbol: "ƒ"},
	{Code: "AOA", Name: "Angolan Kwanza", Symbol: "Kz"},
	{Code: "ARS", Name: "Argentine Peso", Symbol: "$"},
	{Code: "AUD", Name: "Australian Dollar", Symbol: "$"},
	{Code: "AWG", Name: "Aruban Florin", Symbol: "ƒ"},
	{Code: "AZN", Name: "Azerbaijani Manat", Symbol: "₼"},
	{Code: "BAM", Name: "Bosnia-Herzegovina Convertible Mark", Symbol: "KM"},
	{Code: "BBD", Name: "Barbadian Dollar", Symbol: "$"},
	{Code: "BDT", Name: "Bangladeshi Taka", Symbol: "৳"},
	{Code: "BGN", Name: "Bulgarian Lev", Symbol: "лв"},
	{Code: "BHD", Name: "Bahraini Dinar", Symbol: ".د.ب"},
	{Code: "BIF", Name: "Burundian Franc", Symbol: "FBu"},
	{Code: "BMD", Name: "Bermudian Dollar", Symbol: "$"},
	{Code: "BND", Name: "Brunei Dollar", Symbol: "$"},
	{Code: "BOB", Name: "Bolivian Boliviano", Symbol: "Bs."},
	{Code: "BRL", Name: "Brazilian Real", Symbol: "R$"},
	{Code: "BSD", Name: "Bahamian Dollar", Symbol: "$"},
	{Code: "BTN", Name: "Bhutanese Ngultrum", Symbol: "Nu."},
	{Code: "BWP", Name: "Botswanan Pula", Symbol: "P"},
	{Code: "BYN", Name: "Belarusian Ruble", Symbol: "Br"},
	{Code: "BZD", Name: "Belize Dollar", Symbol: "$"},
	{Code: "CAD", Name: "Canadian Dollar", Symbol: "$"},
	{Code: "CDF", Name: "Congolese Franc", Symbol: "FC"},
	{Code: "CHF", Name: "Swiss Franc", Symbol: "Fr"},
	{Code: "CLP", Name: "Chilean Peso", Symbol: "$"},
	{Code: "CNY", Name: "Chinese Yuan", Symbol: "¥"},
	{Code: "COP", Name: "Colombian Peso", Symbol: "$"},
	{Code: "CRC", Name: "Costa Rican Colon", Symbol: "₡"},
	{Code: "CUP", Name: "Cuban Peso", Symbol: "$"},
	{Code: "CVE", Name: "Cape Verdean Escudo", Symbol: "Esc"},
	{Code: "CZK", Name: "Czech Koruna", Symbol: "Kč"},
	{Code: "DJF", Name: "Djiboutian Franc", Symbol: "Fdj"},
	{Code: "DKK", Name: "Danish Krone", Symbol: "kr."},
	{Code: "DOP", Name: "Dominican Peso", Symbol: "$"},
	{Code: "DZD", Name: "Algerian Dinar", Symbol: "دج"},
	{Code: "EGP", Name: "Egyptian Pound", Symbol: "£"},
	{Code: "ERN", Name: "Eritrean Nakfa", Symbol: "Nfk"},
	{Code: "ETB", Name: "Ethiopian Birr", Symbol: "Br"},
	{Code: "EUR", Name: "Euro", Symbol: "€"},
	{Code: "FJD", Name: "Fijian Dollar", Symbol: "$"},
	{Code: "FKP", Name: "Falkland Islands Pound", Symbol: "£"},
	{Code: "GBP", Name: "British Pound Sterling", Symbol: "£"},
	{Code: "GEL", Name: "Georgian Lari", Symbol: "₾"},
	{Code: "GHS", Name: "Ghanaian Cedi", Symbol: "₵"},
	{Code: "GIP", Name: "Gibraltar Pound", Symbol: "£"},
	{Code: "GMD", Name: "Gambian Dalasi", Symbol: "D"},
	{Code: "GNF", Name: "Guinean Franc", Symbol: "FG"},
	{Code: "GTQ", Name: "Guatemalan Quetzal", Symbol: "Q"},
	{Code: "GYD", Name: "Guyanese Dollar", Symbol: "$"},
	{Code: "HKD", Name: "Hong Kong Dollar", Symbol: "$"},
	{Code: "HNL", Name: "Honduran Lempira", Symbol: "L"},
	{Code: "HTG", Name: "Haitian Gourde", Symbol: "G"},
	{Code: "HUF", Name: "Hungarian Forint", Symbol: "Ft"},
	{Code: "IDR", Name: "Indonesian Rupiah", Symbol: "Rp"},
	{Code: "ILS", Name: "Israeli New Shekel", Symbol: "₪"},
	{Code: "INR", Name: "Indian Rupee", Symbol: "₹"},
	{Code: "IQD", Name: "Iraqi Dinar", Symbol: "ع.د"},
	{Code: "IRR", Name: "Iranian Rial", Symbol: "﷼"},
	{Code: "ISK", Name: "Icelandic Krona", Symbol: "kr"},
	{Code: "JMD", Name: "Jamaican Dollar", Symbol: "$"},
	{Code: "JOD", Name: "Jordanian Dinar", Symbol: "د.ا"},
	{Code: "JPY", Name: "Japanese Yen", Symbol: "¥"},
	{Code: "KES", Name: "Kenyan Shilling", Symbol: "KSh"},
	{Code: "KGS", Name: "Kyrgyzstani Som", Symbol: "с"},
	{Code: "KHR", Name: "Cambodian Riel", Symbol: "៛"},
	{Code: "KMF", Name: "Comorian Franc", Symbol: "CF"},
	{Code: "KRW", Name: "South Korean Won", Symbol: "₩"},
	{Code: "KWD", Name: "Kuwaiti Dinar", Symbol: "د.ك"},
	{Code: "KYD", Name: "Cayman Islands Dollar", Symbol: "$"},
	{Code: "KZT", Name: "Kazakhstani Tenge", Symbol: "₸"},
	{Code: "LAK", Name: "Laotian Kip", Symbol: "₭"},
	{Code: "LBP", Name: "Lebanese Pound", Symbol: "ل.ل"},
	{Code: "LKR", Name: "Sri Lankan Rupee", Symbol: "Rs"},
	{Code: "LRD", Name: "Liberian Dollar", Symbol: "$"},
	{Code: "LSL", Name: "Lesotho Loti", Symbol: "L"},
	{Code: "LYD", Name: "Libyan Dinar", Symbol: "ل.د"},
	{Code: "MAD", Name: "Moroccan Dirham", Symbol: "د.م."},
	{Code: "MDL", Name: "Moldovan Leu", Symbol: "L"},
	{Code: "MGA", Name: "Malagasy Ariary", Symbol: "Ar"},
	{Code: "MKD", Name: "Macedonian Denar", Symbol: "ден"},
	{Code: "MMK", Name: "Myanmar Kyat", Symbol: "Ks"},
	{Code: "MNT", Name: "Mongolian Tugrik", Symbol: "₮"},
	{Code: "MOP", Name: "Macanese Pataca", Symbol: "P"},
	{Code: "MRU", Name: "Mauritanian Ouguiya", Symbol: "UM"},
	{Code: "MUR", Name: "Mauritian Rupee", Symbol: "₨"},
	{Code: "MVR", Name: "Maldivian Rufiyaa", Symbol: "Rf"},
	{Code: "MWK", Name: "Malawian Kwacha", Symbol: "MK"},
	{Code: "MXN", Name: "Mexican Peso", Symbol: "$"},
	{Code: "MYR", Name: "Malaysian Ringgit", Symbol: "RM"},
	{Code: "MZN", Name: "Mozambican Metical", Symbol: "MT"},
	{Code: "NAD", Name: "Namibian Dollar", Symbol: "$"},
	{Code: "NGN", Name: "Nigerian Naira", Symbol: "₦"},
	{Code: "NIO", Name: "Nicaraguan Cordoba", Symbol: "C$"},
	{Code: "NOK", Name: "Norwegian Krone", Symbol: "kr"},
	{Code: "NPR", Name: "Nepalese Rupee", Symbol: "₨"},
	{Code: "NZD", Name: "New Zealand Dollar", Symbol: "$"},
	{Code: "OMR", Name: "Omani Rial", Symbol: "﷼"},
	{Code: "PAB", Name: "Panamanian Balboa", Symbol: "B/."},
	{Code: "PEN", Name: "Peruvian Sol", Symbol: "S/"},
	{Code: "PGK", Name: "Papua New Guinean Kina", Symbol: "K"},
	{Code: "PHP", Name: "Philippine Peso", Symbol: "₱"},
	{Code: "PKR", Name: "Pakistani Rupee", Symbol: "₨"},
	{Code: "PLN", Name: "Polish Zloty", Symbol: "zł"},
	{Code: "PYG", Name: "Paraguayan Guarani", Symbol: "₲"},
	{Code: "QAR", Name: "Qatari Riyal", Symbol: "﷼"},
	{Code: "RON", Name: "Romanian Leu", Symbol: "lei"},
	{Code: "RSD", Name: "Serbian Dinar", Symbol: "дин."},
	{Code: "RUB", Name: "Russian Ruble", Symbol: "₽"},
	{Code: "RWF", Name: "Rwandan Franc", Symbol: "FRw"},
	{Code: "SAR", Name: "Saudi Riyal", Symbol: "﷼"},
	{Code: "SBD", Name: "Solomon Islands Dollar", Symbol: "$"},
	{Code: "SCR", Name: "Seychellois Rupee", Symbol: "₨"},
	{Code: "SDG", Name: "Sudanese Pound", Symbol: "£"},
	{Code: "SEK", Name: "Swedish Krona", Symbol: "kr"},
	{Code: "SGD", Name: "Singapore Dollar", Symbol: "$"},
	{Code: "SHP", Name: "Saint Helena Pound", Symbol: "£"},
	{Code: "SLE", Name: "Sierra Leonean Leone", Symbol: "Le"},
	{Code: "SOS", Name: "Somali Shilling", Symbol: "Sh"},
	{Code: "SRD", Name: "Surinamese Dollar", Symbol: "$"},
	{Code: "SSP", Name: "South Sudanese Pound", Symbol: "£"},
	{Code: "STN", Name: "Sao Tome and Principe Dobra", Symbol: "Db"},
	{Code: "SYP", Name: "Syrian Pound", Symbol: "£"},
	{Code: "SZL", Name: "Swazi Lilangeni", Symbol: "E"},
	{Code: "THB", Name: "Thai Baht", Symbol: "฿"},
	{Code: "TJS", Name: "Tajikistani Somoni", Symbol: "ЅМ"},
	{Code: "TMT", Name: "Turkmenistani Manat", Symbol: "m"},
	{Code: "TND", Name: "Tunisian Dinar", Symbol: "د.ت"},
	{Code: "TOP", Name: "Tongan Paanga", Symbol: "T$"},
	{Code: "TRY", Name: "Turkish Lira", Symbol: "₺"},
	{Code: "TTD", Name: "Trinidad and Tobago Dollar", Symbol: "$"},
	{Code: "TWD", Name: "New Taiwan Dollar", Symbol: "NT$"},
	{Code: "TZS", Name: "Tanzanian Shilling", Symbol: "Sh"},
	{Code: "UAH", Name: "Ukrainian Hryvnia", Symbol: "₴"},
	{Code: "UGX", Name: "Ugandan Shilling", Symbol: "USh"},
	{Code: "USD", Name: "United States Dollar", Symbol: "$"},
	{Code: "UYU", Name: "Uruguayan Peso", Symbol: "$"},
	{Code: "UZS", Name: "Uzbekistani Som", Symbol: "so'm"},
	{Code: "VES", Name: "Venezuelan Bolivar", Symbol: "Bs."},
	{Code: "VND", Name: "Vietnamese Dong", Symbol: "₫"},
	{Code: "VUV", Name: "Vanuatu Vatu", Symbol: "Vt"},
	{Code: "WST", Name: "Samoan Tala", Symbol: "T"},
	{Code: "XAF", Name: "Central African CFA Franc", Symbol: "FCFA"},
	{Code: "XCD", Name: "East Caribbean Dollar", Symbol: "$"},
	{Code: "XOF", Name: "West African CFA Franc", Symbol: "CFA"},
	{Code: "XPF", Name: "CFP Franc", Symbol: "₣"},
	{Code: "YER", Name: "Yemeni Rial", Symbol: "﷼"},
	{Code: "ZAR", Name: "South African Rand", Symbol: "R"},
	{Code: "ZMW", Name: "Zambian Kwacha", Symbol: "ZK"},
}

var currencySet = func() map[string]Currency {
	m := make(map[string]Currency, len(currencies))
	for _, c := range currencies {
		m[c.Code] = c
	}
	return m
}()

func Currencies() []Currency {
	return slices.Clone(currencies)
}

func IsValidCurrency(code string) bool {
	_, ok := currencySet[strings.ToUpper(strings.TrimSpace(code))]
	return ok
}

func NormalizeCurrency(code, fallback string) string {
	c := strings.ToUpper(strings.TrimSpace(code))
	if IsValidCurrency(c) {
		return c
	}
	if IsValidCurrency(fallback) {
		return strings.ToUpper(fallback)
	}
	return "USD"
}
