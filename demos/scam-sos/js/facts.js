// Every fact the app states, with the exact sentence from the source page and where it was checked.
// Rule: if a fact is not here, the app does not say it. Quotes were copied from the live pages on
// CHECKED. Re-check before any release: numbers, rules and links can change.
export const CHECKED = "2026-12-20";

export const SOURCES = {
  dot_sfc: { publisher: "Department of Telecommunications, Sanchar Saathi (Chakshu)", url: "https://sancharsaathi.gov.in/sfc/" },
  pib_mha: { publisher: "PIB, Ministry of Home Affairs", url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2287039" },
  pib_dot: { publisher: "PIB, Ministry of Communications", url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2223779" },
  rbi: { publisher: "Reserve Bank of India, circular on customer liability in unauthorised electronic banking transactions (2017)", url: "https://rbi.org.in/Scripts/NotificationUser.aspx?Id=11040&Mode=0" },
  pti_i4c: { publisher: "The Federal (PTI), on the I4C advisory", url: "https://thefederal.com/category/news/digital-arrest-police-wont-arrest-you-on-video-calls-i4c-advisory-148882" },
  tt_rbi: { publisher: "Telangana Today, quoting an RBI message", url: "https://telanganatoday.com/digital-arrest-the-con-that-thrives-on-fear-of-law-enforcement" },
};

export const FACTS = {
  lost_money_report: {
    en: "Lost money? Report it at the cyber crime helpline 1930 or at cybercrime.gov.in.",
    te: "డబ్బు పోయిందా? సైబర్ క్రైమ్ హెల్ప్‌లైన్ 1930కి లేదా cybercrime.gov.in లో ఫిర్యాదు చేయండి.",
    quotes: [
      { src: "dot_sfc", text: "Note: If you have already lost money, please report at cyber crime helpline 1930 or cybercrime.gov.in." },
      { src: "pib_mha", text: "A toll-free Helpline number ‘1930’ has been operationalized to get assistance in lodging online cyber complaints." },
    ],
  },
  chakshu: {
    en: "A suspicious call, SMS or WhatsApp message (no money lost) can be reported on Chakshu, part of Sanchar Saathi (sancharsaathi.gov.in).",
    te: "అనుమానాస్పద కాల్, SMS లేదా వాట్సాప్ మెసేజ్ (డబ్బు పోకపోతే) సంచార్ సాథీలోని చక్షు (sancharsaathi.gov.in) లో రిపోర్ట్ చేయవచ్చు.",
    quotes: [
      { src: "dot_sfc", text: "Chakshu facilitates citizens to report the suspected fraud communications" },
      { src: "pib_dot", text: "Chakshu facility of Sanchar Saathi enables citizens to report suspected fraud communications under various categories." },
    ],
  },
  bank_24x7: {
    en: "Banks must let you report an unauthorised transaction 24x7, including by replying to their SMS or e-mail alert.",
    te: "అనధికార లావాదేవీని 24x7 రిపోర్ట్ చేసే అవకాశం బ్యాంకులు ఇవ్వాలి, వాటి SMS లేదా ఈ-మెయిల్ అలర్ట్‌కు రిప్లై ఇవ్వడం ద్వారా కూడా.",
    quotes: [
      { src: "rbi", text: "banks must provide customers with 24x7 access through multiple channels" },
      { src: "rbi", text: "Banks shall also enable customers to instantly respond by \"Reply\" to the SMS and e-mail alerts" },
    ],
  },
  three_days: {
    en: "RBI rule: if the fault lies with neither you nor the bank, and you tell the bank within three working days of its alert, you are entitled to zero liability.",
    te: "RBI నియమం: తప్పు మీది కాకుండా, బ్యాంకుది కాకుండా ఉండి, బ్యాంక్ అలర్ట్ వచ్చిన మూడు పని దినాల్లో మీరు బ్యాంకుకు చెబితే, మీపై ఎలాంటి భారం ఉండదు (జీరో లయబిలిటీ).",
    quotes: [
      { src: "rbi", text: "Third party breach where the deficiency lies neither with the bank nor with the customer but lies elsewhere in the system, and the customer notifies the bank within three working days of receiving the communication from the bank regarding the unauthorised transaction." },
    ],
  },
  shared_credentials: {
    en: "RBI rule: if you shared your payment details (like an OTP or PIN), you bear the loss until you report it to the bank. Losses after you report are borne by the bank. So report at once.",
    te: "RBI నియమం: మీరు చెల్లింపు వివరాలు (OTP, PIN వంటివి) చెప్పి ఉంటే, బ్యాంకుకు రిపోర్ట్ చేసే వరకు నష్టం మీదే. రిపోర్ట్ చేసిన తర్వాత జరిగే నష్టం బ్యాంకుది. అందుకే వెంటనే రిపోర్ట్ చేయండి.",
    quotes: [
      { src: "rbi", text: "In cases where the loss is due to negligence by a customer, such as where he has shared the payment credentials, the customer will bear the entire loss until he reports the unauthorised transaction to the bank. Any loss occurring after the reporting of the unauthorised transaction shall be borne by the bank." },
    ],
  },
  ten_days: {
    en: "RBI rule: once you report it, the bank must credit the amount back (a \"shadow reversal\") within 10 working days.",
    te: "RBI నియమం: మీరు రిపోర్ట్ చేశాక, బ్యాంక్ 10 పని దినాల్లో ఆ మొత్తాన్ని మీ ఖాతాలో జమ చేయాలి (షాడో రివర్సల్).",
    quotes: [
      { src: "rbi", text: "On being notified by the customer, the bank shall credit (shadow reversal) the amount involved in the unauthorised electronic transaction to the customer’s account within 10 working days from the date of such notification by the customer" },
    ],
  },
  no_video_arrest: {
    en: "CBI, police, customs, ED or judges do not arrest people on video calls. There is no \"digital arrest\" in the law. Do not pay; call 1930.",
    te: "CBI, పోలీసులు, కస్టమ్స్, ED లేదా జడ్జీలు వీడియో కాల్‌లో అరెస్ట్ చేయరు. చట్టంలో \"డిజిటల్ అరెస్ట్\" అనేదే లేదు. డబ్బు చెల్లించకండి; 1930కి కాల్ చేయండి.",
    quotes: [
      { src: "pti_i4c", text: "\"Don't Panic, Stay Alert. CBI/Police/Custom/ED/Judges DO NOT arrest you on video call,\" stated the advisory issued on Saturday." },
      { src: "tt_rbi", text: "A recent message sent out by the central bank reads, “Are you being threatened with a digital arrest? There is no such thing in the law. Do not share personal or financial information or make payments. Call 1930 for help.”" },
    ],
  },
};

/** Official links the app may open. Anything else is refused by the host page. */
export const LINKS = {
  call1930: "tel:1930",
  ncrp: "https://cybercrime.gov.in/",
  chakshu: "https://sancharsaathi.gov.in/sfc/",
};
