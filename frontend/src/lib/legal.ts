/* Terms and privacy text. Plain language, kept here (not in the locale files) because it is long.
 * This is a working draft written for a small Nepal-based service; have a local lawyer review it before relying on it. */
export type Block = { h: string; p: string[] };
export type Doc = { title: string; updated: string; blocks: Block[] };
export type LegalSet = { terms: Doc; privacy: Doc };

const UPDATED = "2026-12-21";

export const legal: Record<"en" | "ne", LegalSet> = {
  en: {
    terms: {
      title: "Terms of service",
      updated: UPDATED,
      blocks: [
        { h: "1. What Hisab is", p: ["Hisab is a bookkeeping tool for traders. It records sales, payments received and the balance each customer owes (the khata). It is a record-keeping aid. It does not move money, and it is not accounting, tax or legal advice."] },
        { h: "2. Your account", p: ["The shop owner creates the account and is responsible for the people they add as helpers, for keeping passwords private, and for the accuracy of what is entered. Tell us at once if you think someone else has your password."] },
        { h: "3. Trial, plans and payment", p: ["New shops get a free trial. When it ends you can still open and download all your records, but you cannot add or change entries until a paid plan is active.", "Prices are shown on the plan page in the app. You pay by eSewa, Khalti or bank transfer outside the app, then send us the reference. Access is extended after we confirm the payment. Plans do not renew by themselves.", "If you paid and think something is wrong, contact us and we will look at it case by case."] },
        { h: "4. Your data", p: ["The records you enter belong to you. You can download all of them as an Excel file at any time, including after your plan ends.", "You can ask us to delete your shop from Settings. We delete it after checking that the request is really from you. Deletion removes all customers, entries and logins of the shop and cannot be undone."] },
        { h: "5. Acceptable use", p: ["Do not use Hisab to break the law, to attack or overload the service, or to try to reach another shop's data. We may suspend a shop that does."] },
        { h: "6. Availability and backups", p: ["We work to keep Hisab running and make regular backups, but we do not promise it will always be available or error-free. Keep your weekly emailed Excel copy; it is your own backup."] },
        { h: "7. Limits of responsibility", p: ["Hisab is provided as it is. To the extent the law allows, we are not responsible for losses that come from wrong entries, from the service being unavailable, or from decisions you make using the records."] },
        { h: "8. Changes", p: ["We may change these terms or the service. If a change matters, we will tell shop owners in the app or by email. Continuing to use Hisab after that means you accept the change."] },
        { h: "9. Contact", p: ["Questions about these terms: raghabendrashah.dev@gmail.com or WhatsApp +977 9861568555."] },
      ],
    },
    privacy: {
      title: "Privacy policy",
      updated: UPDATED,
      blocks: [
        { h: "1. What we keep", p: ["Account details: your name, the shop name and address, your phone number and email, and a password stored only in hashed form.", "What you enter: your customers' names and phone numbers, sales, payments and balances.", "Security records: sign-in times, the device and the network address used, so that we can spot misuse."] },
        { h: "2. Why we keep it", p: ["To run the service for you: show your khata, sync between your devices, send sign-in codes, reset links, weekly backups and plan reminders, and handle your payments and support requests."] },
        { h: "3. Who can see it", p: ["Your data is visible to you and the helpers you add. The platform administrator can see shop-level information (shop name, owner contact, plan status, activity counts) to run the service and give support. We do not sell your data and we do not use it for advertising."] },
        { h: "4. Services we rely on", p: ["The service runs on cloud hosting and database providers (currently Render and Neon). SMS codes go through an SMS provider and emails through an email server. They process data only to deliver their service to us."] },
        { h: "5. How long we keep it", p: ["We keep your data while your shop exists. When a shop is deleted, its records are removed from the live system. Older backups are overwritten on their regular cycle. Security records and a single line noting that a shop was deleted may be kept."] },
        { h: "6. Your choices", p: ["You can download all your records as Excel at any time, change your contact details in Settings, and ask for your shop to be deleted. You can also ask us what we hold about you."] },
        { h: "7. Cookies and storage", p: ["Hisab uses a sign-in cookie and stores your records on your device so it works offline. There are no advertising or tracking cookies."] },
        { h: "8. Contact", p: ["Privacy questions or requests: raghabendrashah.dev@gmail.com or WhatsApp +977 9861568555."] },
      ],
    },
  },
  ne: {
    terms: {
      title: "सेवाका सर्तहरू",
      updated: UPDATED,
      blocks: [
        { h: "१. हिसाब के हो", p: ["हिसाब व्यापारीहरूका लागि लेखा-रेकर्ड राख्ने औजार हो। यसले बिक्री, प्राप्त रकम र हरेक ग्राहकले तिर्न बाँकी रकम (खाता) लेख्छ। यो रेकर्ड राख्ने सहयोगी मात्र हो। यसले पैसा सार्दैन, र यो लेखा, कर वा कानुनी सल्लाह होइन।"] },
        { h: "२. तपाईंको खाता", p: ["पसल मालिकले खाता खोल्छन् र आफूले थपेका सहयोगीहरू, पासवर्डको गोपनीयता र लेखिएको विवरणको शुद्धताको जिम्मेवार हुन्छन्। अरू कसैलाई पासवर्ड थाहा भयो जस्तो लागे तुरुन्तै हामीलाई भन्नुहोस्।"] },
        { h: "३. परीक्षण, योजना र भुक्तानी", p: ["नयाँ पसलले निःशुल्क परीक्षण पाउँछ। यो सकिएपछि पनि सबै रेकर्ड हेर्न र डाउनलोड गर्न सकिन्छ, तर सशुल्क योजना सक्रिय नभएसम्म नयाँ प्रविष्टि थप्न वा बदल्न मिल्दैन।", "मूल्य एपको योजना पृष्ठमा देखिन्छ। तपाईं एपबाहिर eSewa, Khalti वा बैंक ट्रान्सफरबाट तिर्नुहुन्छ र हामीलाई रेफरेन्स पठाउनुहुन्छ। भुक्तानी पुष्टि भएपछि अवधि थपिन्छ। योजना आफैं नवीकरण हुँदैन।", "तिरिसकेपछि केही गडबड लागे हामीलाई सम्पर्क गर्नुहोस्; हामी केस हेरेर समाधान गर्छौं।"] },
        { h: "४. तपाईंको डेटा", p: ["तपाईंले लेखेका रेकर्ड तपाईंकै हुन्। योजना सकिएपछि पनि जुनसुकै बेला सबै रेकर्ड Excel फाइलमा डाउनलोड गर्न सकिन्छ।", "सेटिङबाट पसल मेटाउन अनुरोध गर्न सकिन्छ। अनुरोध साँच्चै तपाईंको हो भनी जाँचेपछि हामी मेट्छौं। मेटाउँदा पसलका सबै ग्राहक, प्रविष्टि र लगइन हट्छन् र फर्काउन सकिँदैन।"] },
        { h: "५. स्वीकार्य प्रयोग", p: ["हिसाबलाई कानुन उल्लङ्घन गर्न, सेवामा आक्रमण वा बोझ थप्न, वा अर्को पसलको डेटा हेर्न प्रयोग नगर्नुहोस्। त्यसो गर्ने पसल हामी निलम्बन गर्न सक्छौं।"] },
        { h: "६. उपलब्धता र ब्याकअप", p: ["हामी हिसाब चलिरहोस् भनी प्रयास गर्छौं र नियमित ब्याकअप लिन्छौं, तर सधैं उपलब्ध वा त्रुटिरहित हुन्छ भनी वचन दिँदैनौं। हप्तैपिच्छे इमेलमा आउने Excel प्रति सुरक्षित राख्नुहोस्; त्यो तपाईंको आफ्नै ब्याकअप हो।"] },
        { h: "७. जिम्मेवारीको सीमा", p: ["हिसाब जस्तो छ त्यस्तै उपलब्ध गराइन्छ। कानुनले दिएको हदसम्म गलत प्रविष्टि, सेवा उपलब्ध नहुनु वा रेकर्डका आधारमा तपाईंले गरेको निर्णयबाट भएको नोक्सानीको जिम्मेवारी हामी लिँदैनौं।"] },
        { h: "८. परिवर्तन", p: ["हामी यी सर्त वा सेवा बदल्न सक्छौं। महत्त्वपूर्ण परिवर्तन भए एपमा वा इमेलबाट मालिकहरूलाई जानकारी दिन्छौं। त्यसपछि पनि प्रयोग जारी राख्नु भनेको परिवर्तन स्वीकार्नु हो।"] },
        { h: "९. सम्पर्क", p: ["यी सर्तबारे प्रश्न: raghabendrashah.dev@gmail.com वा WhatsApp +977 9861568555।"] },
      ],
    },
    privacy: {
      title: "गोपनीयता नीति",
      updated: UPDATED,
      blocks: [
        { h: "१. हामीले के राख्छौं", p: ["खाताको विवरण: तपाईंको नाम, पसलको नाम र ठेगाना, फोन नम्बर र इमेल, र पासवर्ड (हाश गरिएको रूपमा मात्र)।", "तपाईंले लेखेको विवरण: ग्राहकका नाम र फोन नम्बर, बिक्री, प्राप्त रकम र बाँकी।", "सुरक्षा रेकर्ड: साइन-इनको समय, प्रयोग गरिएको उपकरण र नेटवर्क ठेगाना, जसले दुरुपयोग पहिचान गर्न मद्दत गर्छ।"] },
        { h: "२. किन राख्छौं", p: ["तपाईंलाई सेवा दिन: खाता देखाउन, उपकरणहरूबीच सिंक गर्न, साइन-इन कोड, रिसेट लिङ्क, साप्ताहिक ब्याकअप र योजना सम्झना पठाउन, तथा भुक्तानी र सहयोग अनुरोध सम्हाल्न।"] },
        { h: "३. को देख्न सक्छ", p: ["तपाईंको डेटा तपाईं र तपाईंले थपेका सहयोगीले देख्न सक्छन्। प्लेटफर्म प्रशासकले सेवा चलाउन र सहयोग दिन पसल-स्तरको जानकारी (पसलको नाम, मालिकको सम्पर्क, योजनाको अवस्था, गतिविधिको संख्या) हेर्न सक्छन्। हामी डेटा बेच्दैनौं र विज्ञापनका लागि प्रयोग गर्दैनौं।"] },
        { h: "४. हामीले प्रयोग गर्ने सेवा", p: ["सेवा क्लाउड होस्टिङ र डेटाबेस प्रदायकमा (हाल Render र Neon) चल्छ। SMS कोड SMS प्रदायकबाट र इमेल इमेल सर्भरबाट जान्छ। तिनीहरूले हामीलाई सेवा दिन मात्र डेटा प्रशोधन गर्छन्।"] },
        { h: "५. कति समय राख्छौं", p: ["पसल रहेसम्म डेटा राख्छौं। पसल मेटिएपछि रेकर्ड चलिरहेको प्रणालीबाट हटाइन्छ। पुराना ब्याकअप आफ्नो नियमित चक्रमा मेटिन्छन्। सुरक्षा रेकर्ड र पसल मेटिएको जनाउने एउटा पङ्क्ति राखिन सक्छ।"] },
        { h: "६. तपाईंको विकल्प", p: ["जुनसुकै बेला सबै रेकर्ड Excel मा डाउनलोड गर्न, सेटिङमा सम्पर्क विवरण बदल्न र पसल मेटाउन अनुरोध गर्न सकिन्छ। हामीसँग तपाईंको के छ भनी सोध्न पनि सकिन्छ।"] },
        { h: "७. कुकी र भण्डारण", p: ["हिसाबले साइन-इन कुकी प्रयोग गर्छ र अफलाइन चल्न तपाईंको उपकरणमा रेकर्ड राख्छ। विज्ञापन वा ट्र्याकिङ कुकी छैनन्।"] },
        { h: "८. सम्पर्क", p: ["गोपनीयतासम्बन्धी प्रश्न वा अनुरोध: raghabendrashah.dev@gmail.com वा WhatsApp +977 9861568555।"] },
      ],
    },
  },
};
