<p align="center">
  <sub>
    <a href="https://github.com/campfirium/foliole/blob/dev/README.md">English</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.de.md">Deutsch</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.es.md">Español</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.fr.md">Français</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.hi.md">हिन्दी</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.it.md">Italiano</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.ja.md">日本語</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.ko.md">한국어</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.pl.md">Polski</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.pt.md">Português</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.ru.md">Русский</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.zh.md">简体中文</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.zh-Hant.md">繁體中文</a>
  </sub>
</p>

# Foliole

पढ़ना सचमुच पूरा करें।<br>
चरणबद्ध पठन के लिए एक सहज ऐप।

Foliole अभी बीटा में है और macOS, Windows, Linux (प्रायोगिक), iOS और Android पर उपलब्ध है।<br>
आप [ऑनलाइन डेमो](https://foliole.app/hi/demo/) में भी Foliole आज़मा सकते हैं।

<p align="center">
  <img src="../../../assets/screenshots/foliole-desktop.png" alt="Foliole डेस्कटॉप ऐप में दस्तावेज़ों की लाइब्रेरी, पढ़ने का पैनल और शेड्यूलिंग पैनल।" width="900">
</p>

## ऑनलाइन डेमो

[ऑनलाइन डेमो खोलें](https://foliole.app/hi/demo/)

यह इंटरैक्टिव डेमो आपके ब्राउज़र में स्थानीय रूप से चलता है। Foliole आज़माने के लिए कुछ भी इंस्टॉल करने की ज़रूरत नहीं है।

## डेमो वीडियो

[YouTube पर डेमो वीडियो देखें](https://youtu.be/Cp-EaCVS-Ds)

## डिज़ाइन के सिद्धांत

### ओपन सोर्स

सोर्स कोड GNU AGPL-3.0-only के अंतर्गत ओपन सोर्स है। कोई भी इम्प्लीमेंटेशन की जांच कर सकता है और सोर्स कोड से Foliole बना सकता है।

<p align="center">
  <img src="../../../assets/screenshots/Open%20Source.png" alt="Foliole के डेस्कटॉप इंटरफ़ेस की झलक।" width="900">
</p>

### डेटा खुला है

Foliole SQLite डेटाबेस का इस्तेमाल करता है और डेटा की एक प्रति Markdown में भी उपलब्ध कराता है। इससे सामग्री पढ़ना, दूसरी जगह ले जाना और दोबारा इस्तेमाल करना आसान होता है।

<p align="center">
  <img src="../../../assets/screenshots/Open%20Data.png" alt="Foliole में दस्तावेज़ों की लाइब्रेरी और पढ़ने की जगह।" width="900">
</p>

### स्थानीय डेटा को प्राथमिकता

खाते बनाने की कोई व्यवस्था नहीं है और सिंक के लिए कोई केंद्रीय क्लाउड सेवा नहीं है। सारा डेटा आपके अपने डिवाइस पर रहता है। डिवाइस स्थानीय नेटवर्क के ज़रिए सिंक होते हैं।

<p align="center">
  <img src="../../../assets/screenshots/Local%20First.png" alt="Foliole में स्थानीय सामग्री पढ़ने की जगह।" width="900">
</p>

## मुख्य सुविधाएँ

### चरणबद्ध पठन की अंतर्निहित सुविधा

Foliole को Piotr Woźniak के चरणबद्ध पठन के विचारों के आधार पर बनाया गया है। पढ़ते हुए ही आप अंश निकाल सकते हैं, पाठ के कुछ हिस्से छिपाकर रिक्त स्थान वाले सवाल बना सकते हैं और सामग्री को निखार सकते हैं।

<p align="center">
  <img src="../../../assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole के पढ़ने वाले पैनल में सामग्री से निकाले गए नोट्स।" width="900">
</p>

### अंतर्निहित FSRS शेड्यूलिंग

Foliole में FSRS (Free Spaced Repetition Scheduler) शामिल है। यह दोहराई का समय तय करने वाला एक खुला और कुशल एल्गोरिदम है।

<p align="center">
  <img src="../../../assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole डेस्कटॉप ऐप में शेड्यूलिंग पैनल।" width="900">
</p>

### पढ़ने की सामग्री एक जगह लाएँ

आप अलग-अलग स्रोतों की सामग्री एक जगह रख सकते हैं: स्थानीय फ़ाइलें, वेब दस्तावेज़, Obsidian में रखे नोट्स, Readwise Reader से निर्यात की गई सामग्री और दूसरे ऐप से चुना गया टेक्स्ट।

<p align="center">
  <img src="../../../assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole में दस्तावेज़ों की सूची और पढ़ने की सामग्री के स्रोत।" width="900">
</p>

### बाहरी दस्तावेज़ों की इंडेक्सिंग

Foliole मूल फ़ाइलों को कॉपी या स्थानांतरित किए बिना आपके कंप्यूटर के दूसरे स्थानीय फ़ोल्डरों को इंडेक्स करता है। इससे बाहरी दस्तावेज़ों की एक लाइब्रेरी बनती है, जिसे आप समर्थित ऐप में खोज, देख और इस्तेमाल कर सकते हैं।

<p align="center">
  <img src="../../../assets/screenshots/Index%20External%20Documents.png" alt="Foliole में दस्तावेज़ नेविगेशन और इंडेक्स किए गए फ़ोल्डर।" width="900">
</p>

### जटिल सामग्री का समर्थन

Foliole Markdown, PDF और EPUB के साथ-साथ LaTeX के गणितीय सूत्र, कोड ब्लॉक और अन्य तरह की सामग्री भी दिखा सकता है।

<p align="center">
  <img src="../../../assets/screenshots/Complex%20Content%20Support.png" alt="Foliole में जटिल सामग्री पढ़ने का दृश्य।" width="900">
</p>

### कमांड लाइन और एजेंट के साथ काम

टर्मिनल और स्थानीय एजेंट Foliole में सामग्री पढ़, लिख और व्यवस्थित कर सकते हैं। Foliole Aide की मदद से आप अपने ChatGPT प्लान में शामिल Codex उपयोग सीमा के भीतर सीधे ऐप में Codex इस्तेमाल कर सकते हैं।

<p align="center">
  <img src="../../../assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide डेस्कटॉप ऐप में सामग्री के साथ काम करते हुए।" width="900">
</p>

### विकसित होते विषय प्रकाशित करें

Foliole में विकसित होते विषयों (Topics) को अपनी वेबसाइट, WordPress या Discourse पर प्रकाशित करें और वहाँ उन्हें आगे भी अपडेट करते रहें।

<p align="center">
  <img src="../../../assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole में अपडेट होती वेबसाइट की प्रकाशन सेटिंग।" width="900">
</p>

## सोर्स कोड से ऐप बनाएँ

macOS, Windows, Linux, Android और iOS के लिए [बिल्ड गाइड](../../BUILDING.md) देखें। रोज़मर्रा के इस्तेमाल के लिए [प्रकाशित रिलीज़ टैग](https://github.com/campfirium/foliole/releases) से शुरू करें। `dev` शाखा में अभी जारी न किए गए बदलाव होते हैं, जो सामान्य इस्तेमाल पर असर डाल सकते हैं।

## आभार

Piotr Woźniak और Jarrett Ye का विशेष धन्यवाद। SuperMemo, चरणबद्ध पठन और FSRS के बिना Foliole संभव नहीं होता।

इन ओपन सोर्स प्रोजेक्ट, घटकों और समुदायों का भी बहुत-बहुत धन्यवाद:

- [better-sqlite3](https://github.com/WiseLibs/better-sqlite3)
- [Capacitor](https://capacitorjs.com)
- [CodeMirror 6](https://codemirror.net)
- [Drizzle ORM](https://orm.drizzle.team)
- [Electron](https://www.electronjs.org)
- [Linux.do](https://linux.do)
- [React](https://react.dev)
- [SQLite](https://www.sqlite.org)
- [TypeScript](https://www.typescriptlang.org)
- [Vite](https://vite.dev)

## लाइसेंस

Foliole **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)** के अंतर्गत ओपन-सोर्स सॉफ़्टवेयर है। पूर्ण शर्तों के लिए [`LICENSE`](../../../LICENSE) देखें।

- **सार्वजनिक सोर्स कोड और GitHub Releases**: `AGPL-3.0-only` के अंतर्गत लाइसेंस प्राप्त हैं। स्वयं बनाए गए बिल्ड `AGPL-3.0-only` के तहत स्वतंत्र रूप से उपयोग किए जा सकते हैं।
- **आधिकारिक ऐप स्टोर वितरण**: Campfirium Ltd. द्वारा Apple App Store, Mac App Store और Google Play पर प्रकाशित आधिकारिक बिल्ड AGPL-3.0 के बजाय प्रत्येक स्टोर की शर्तों के अनुरूप अलग लाइसेंस के तहत जारी किए जाते हैं और इनमें ओपन-सोर्स कोडबेस जैसी ही सुविधाएँ होती हैं। [`STORE-LICENSE.md`](../../../STORE-LICENSE.md) देखें।
- **पिछला कोड और संस्करण**: लाइसेंस परिवर्तन कमिट (`d393c5ea9d71`) से पहले प्रकाशित सभी कोड और संस्करण Apache License 2.0 के अंतर्गत ही लाइसेंस प्राप्त रहेंगे।
- **ट्रेडमार्क**: Foliole नाम, लोगो और आधिकारिक ऐप आइकन Campfirium Ltd. के ट्रेडमार्क हैं और AGPL-3.0 के तहत लाइसेंस प्राप्त नहीं हैं।
- **योगदान**: Foliole बाहरी Pull Requests (कोड, दस्तावेज़ और अनुवाद सहित) स्वीकार नहीं करता। बग रिपोर्ट, सुझाव और प्रश्नों के लिए GitHub Issues और Discussions का स्वागत है; [`CONTRIBUTING.md`](../../../CONTRIBUTING.md) देखें।
