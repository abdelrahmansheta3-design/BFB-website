// All website text in English and Arabic. Edit both languages together.
// Product names, prices, calories and ingredients follow bfb-meals.com.
window.BOXES = [
  {
    id: 'gathering', price: 70, kcal: 1190, img: 'toast',
    en: {
      name: 'BFB Gathering', type: 'Toast box',
      desc: 'Toast sandwiches with smoked turkey and cheese, fresh fruit, mixed nuts, a mini cake and orange juice.',
      ing: ['Toast bread, smoked turkey, sliced cheese, lettuce, mayonnaise', 'Strawberries, kiwi, pineapple, melon', 'Mixed nuts', 'Mini cake', 'Orange juice']
    },
    ar: {
      name: 'BFB Gathering', type: 'بوكس التوست',
      desc: 'ساندويتشات توست بالتركي المدخن والجبن، مع فاكهة طازجة ومكسرات مشكلة وكيكة صغيرة وعصير برتقال.',
      ing: ['خبز توست، تركي مدخن، جبن شرائح، خس، مايونيز', 'فراولة، كيوي، أناناس، شمام', 'مكسرات مشكلة', 'كيكة صغيرة', 'عصير برتقال']
    }
  },
  {
    id: 'sunrise', price: 70, kcal: 990, img: 'fino',
    en: {
      name: 'BFB Sunrise', type: 'Long sandwich box',
      desc: 'A long sesame sandwich with smoked turkey, cheese, lettuce and tomato, with fresh fruit, mixed nuts, a mini cake and orange juice.',
      ing: ['Long sandwich loaf, smoked turkey, sliced cheese, lettuce, tomato, mayonnaise', 'Strawberries, kiwi, pineapple, melon', 'Mixed nuts', 'Mini cake', 'Orange juice']
    },
    ar: {
      name: 'BFB Sunrise', type: 'بوكس الساندويتش الطويل',
      desc: 'ساندويتش طويل بالسمسم مع التركي المدخن والجبن والخس والطماطم، مع فاكهة طازجة ومكسرات مشكلة وكيكة صغيرة وعصير برتقال.',
      ing: ['خبز ساندويتش طويل، تركي مدخن، جبن شرائح، خس، طماطم، مايونيز', 'فراولة، كيوي، أناناس، شمام', 'مكسرات مشكلة', 'كيكة صغيرة', 'عصير برتقال']
    }
  },
  {
    id: 'boost', price: 80, kcal: 1455, img: 'simit',
    en: {
      name: 'BFB Boost', type: 'Simit-style box',
      desc: 'Sesame bread with honey, jam, butter and qishta, sliced cheese and cheddar, olives, fresh vegetables, a mini cake and orange juice.',
      ing: ['Samoon', 'Honey, jam, butter, qishta', 'Sliced cheese, cheddar cubes', 'Olives', 'Cherry tomatoes, cucumber', 'Mini cake', 'Orange juice']
    },
    ar: {
      name: 'BFB Boost', type: 'بوكس السميت',
      desc: 'خبز بالسمسم مع العسل والمربى والزبدة والقشطة، وجبن شرائح وشيدر، وزيتون وخضار طازجة، وكيكة صغيرة وعصير برتقال.',
      ing: ['صمون', 'عسل، مربى، زبدة، قشطة', 'جبن شرائح، مكعبات شيدر', 'زيتون', 'طماطم كرزية، خيار', 'كيكة صغيرة', 'عصير برتقال']
    }
  }
];

// English page text lives in index.html. Arabic page text and shared UI strings are below.
window.T = {
  en: {
    'clk.pre': 'It’s {t} in Dubai. Our kitchen starts at 6:00.',
    'clk.am': 'It’s {t} in Dubai. Our kitchen is preparing this morning’s boxes.',
    'clk.pm': 'It’s {t} in Dubai. Our kitchen is preparing for the mornings ahead.',
    'clk.eve': 'It’s {t} in Dubai. Our kitchen starts again at 6:00.',
    'clk.mon': 'It’s {t} in Dubai. Our kitchen starts again on Monday at 6:00.',
    'eta': 'Earliest delivery: {d}',
    'card.perBox': 'per box', 'card.cur': 'AED', 'card.kcal': 'kcal', 'card.ing': 'Ingredients', 'card.select': 'Select', 'card.selected': 'Selected',
    'card.label': 'Every box carries an ingredients and allergens label. A nut-free version is available on request.',
    'qty.dec': 'Fewer', 'qty.inc': 'More', 'qty.of': 'Quantity of',
    'sel.boxes': 'boxes', 'sel.box': 'box',
    'f.submit.standard': 'Send enquiry', 'f.submit.other': 'Request a Callback',
    'f.note.auto': 'More than 50 boxes selected, so we switched your enquiry to a large order. Our team will call you to plan it.',
    'f.err.fields': 'Please complete the highlighted fields.',
    'f.err.qty': 'Please choose at least one box.',
    'f.err.date': 'Please choose a meeting date at least 48 hours from now.',
    'f.err.time': 'Please choose a delivery time.', 'f.timePick': 'Choose a time',
    'f.sending': 'Sending…',
    'ok.standard': 'Thank you. Your enquiry has reached us, and our team will contact you to confirm your quote.',
    'ok.other': 'Thank you. Our team will contact you to discuss your requirements.',
    'f.fail': 'We could not send your enquiry just now. Please send it on WhatsApp or by email instead. Your details are already filled in.',
    'f.failWa': 'Send on WhatsApp', 'f.failMail': 'Send by email',
    'mail.subj.standard': 'Breakfast order enquiry', 'mail.subj.other': 'Large Order / Corporate Contract Enquiry',
    'wa.hello': 'Hello BFB, I would like a quote for breakfast boxes for a meeting.',
    'k.head': 'New enquiry from the BFB website', 'k.type': 'Enquiry type', 'k.name': 'Name', 'k.company': 'Company', 'k.phone': 'Phone / WhatsApp',
    'k.email': 'Email', 'k.boxes': 'Boxes', 'k.subtotal': 'Boxes subtotal', 'k.date': 'Meeting date', 'k.time': 'Delivery time', 'k.msg': 'Requirements',
    'lang.btn': 'العربية', 'lang.aria': 'التبديل إلى العربية', 'burger': 'Menu'
  },
  ar: {
    'skip': 'انتقل إلى البوكسات',
    'nav.day': 'صباحك معنا', 'nav.boxes': 'البوكسات', 'nav.contact': 'تواصل معنا', 'nav.quote': 'اطلب عرض سعر',
    'hero.kicker': 'للوسطاء العقاريين، قبل زيارة المطوّر',
    'hero.title': 'افتح الاجتماع بانتباه، مش بمجاملة.',
    'hero.lead': 'بوكس فطور شخصي لكل عضو في فريق المطوّر، وفيه QR Code يشغّل فيديو مشروعك قبل ما تتكلم.',
    'hero.cta': 'خطّط صباحك',
    'hero.alt': 'قاعة اجتماعات هادئة في ضوء الصباح، والكراسي حول طاولة طويلة',
    'why.kicker': 'قبل BFB',
    'why.title': 'أغلب الزيارات بتبدأ باردة.',
    'why.lead': 'إنت واحد من كذا زيارة مطوّر في جدول يومهم، وتفاصيل المشاريع بتتلخبط بسرعة. الهدية التقليدية مش هتحل المشكلة دي، لكن إنك توصل للشخص وهو ماسك موبايله أصلاً هو اللي بيفرق.',
    'why.s1': 'من الوسطاء العقاريين بيبدأوا يومهم بمتابعة عملاء.',
    'why.s2': 'من شركات العقارات بتأجل استفسارات بعد الدوام لليوم التالي.',
    'why.s3': 'من الناس بيتفقدوا موبايلهم وهما بياكلوا.',
    'why.bridge': 'وهنا بالظبط QR الخاص بمشروعك بيوصلهم.',
    'day.kicker': 'صباح مع BFB', 'day.title': 'نبدأ قبلك.',
    't1.k': 'في مطبخنا', 't1.t': 'فطورك يُحضَّر في الصباح نفسه.',
    't1.p': 'يفتح مطبخنا في القوز الساعة 6:00. كل بوكس يُحضَّر طازجًا في الصباح نفسه، ويُعبّأ بعناية، وعليه ملصق بمكوناته.',
    't1.alt': 'يد عليها دقيق فوق عجينة طازجة في الصباح الباكر',
    't2.k': 'في الطريق إليك', 't2.t': 'الفطور يصل قبلك.',
    't2.p': 'نوصل إلى مكان اجتماعك قبل بدايته بـ 30 دقيقة، ليكون كل شيء جاهزًا عند وصول أول ضيف. اختر ما يصل إليك:',
    'boxes.bigQ': 'أكثر من 50 بوكس أو طلب متكرر؟', 'boxes.bigA': 'طلب كبير', 'boxes.bigB': 'عقد متكرر',
    'boxes.fine': 'الأسعار للبوكس الواحد. يؤكد فريقنا عرض السعر النهائي معك مباشرة.',
    'sel.go': 'أكمل إلى الطلب',
    't3.k': 'يبدأ اجتماعك', 't3.t': 'كل ضيف يجد بوكسه في انتظاره.',
    't3.p': 'داخل كل بوكس كارت عليه اسم مشروعك ورمز QR. مسحة واحدة بكاميرا الهاتف تفتح فيديو مشروعك.',
    't3.r1t': 'الكارت', 't3.r1': 'اسم مشروعك وشعارك، مطبوعان لهذا الاجتماع.',
    't3.r2t': 'رمز QR', 't3.r2': 'يفتح فيديو مشروعك على أي هاتف، من غير تطبيق.',
    't3.r3t': 'الفيديو', 't3.r3': 'مصوّرنا يصوّر مشروعك، ونحن نجهّز الفيديو الذي يفتحه رمز QR.',
    't3.alt': 'زملاء حول طاولة اجتماعات يستمعون إلى مقدّم',
    't4.k': 'بعد الاجتماع', 't4.t': 'مشروعك يخرج معهم.',
    't4.p': 'بعد انتهاء الاجتماع بوقت طويل، يبقى مشروعك على هواتف ضيوفك، ويمكنهم مشاركة الفيديو بضغطة واحدة.',
    't4.alt': 'مبنى سكني حديث أمام سماء صافية',
    't5.k': 'غدًا، وكل صباح', 't5.t': 'اجتماع واحد، أو كل اجتماعاتك.',
    't5.p': 'بعض الفرق تأتي إلينا لاجتماع واحد، وأخرى تخطط صباحاتها معنا شهرًا بعد شهر. لأكثر من 50 بوكس أو لترتيب ثابت، نخطط الطلب معك مباشرة.',
    't5.a': 'خطّط طلبًا كبيرًا', 't5.b': 'رتّب صباحات متكررة',
    'how.kicker': 'طريقة الطلب', 'how.title': 'طلب بسيط.',
    'how.s1t': 'اختر البوكسات', 'how.s1': 'نوع واحد للجميع، أو مزيج من الأنواع الثلاثة.',
    'how.s2t': 'أرسل التفاصيل', 'how.s2': 'الكميات والتاريخ والوقت والمكان وشعارك. ومصوّرنا يتولى فيديو المشروع.',
    'how.s3t': 'نؤكد ونوصل', 'how.s3': 'نؤكد معك عرض السعر، ثم نوصل قبل بداية اجتماعك بـ 30 دقيقة.',
    'how.dlT': 'اطلب قبل اجتماعك بـ 48 ساعة على الأقل.', 'how.dl': 'من الاثنين إلى السبت، 6 صباحًا حتى 3 عصرًا، من مطبخنا في القوز، دبي.',
    'faq.q1': 'متى يجب أن نطلب؟', 'faq.a1': 'قبل اجتماعك بـ 48 ساعة على الأقل، حتى نجهّز الأكل طازجًا ونطبع الكروت.',
    'faq.q2': 'كيف يعمل الكارت والفيديو؟', 'faq.a2': 'أرسل لنا شعارك واسم مشروعك. كل بوكس فيه كارت عليه اسم مشروعك ورمز QR. مصوّرنا يصوّر مشروعك، والرمز يفتح هذا الفيديو.',
    'faq.q3': 'متى وأين توصلون؟', 'faq.a3': 'إلى مكان اجتماعك في دبي، قبل بدايته بـ 30 دقيقة.',
    'faq.q4': 'ماذا عن المكونات ومسببات الحساسية؟', 'faq.a4': 'مكونات كل بوكس مذكورة في الأعلى، وكل بوكس عليه ملصق بالمكونات ومسببات الحساسية. تتوفر نسخة بدون مكسرات عند الطلب. يُفضّل تناوله خلال 4 ساعات من التوصيل.',
    'c.kicker': 'تواصل معنا', 'c.title': 'خطّط صباحك القادم معنا.',
    'c.lead': 'أرسل طلبك، أو تواصل معنا مباشرة. يتم تأكيد الطلب بعد أن يتحدث معك فريقنا.',
    'c.waT': 'واتساب', 'c.mailT': 'البريد الإلكتروني',
    'c.hours': 'من الاثنين إلى السبت، 6 صباحًا حتى 3 عصرًا · القوز، دبي',
    'f.title': 'طلبك', 'f.type': 'ماذا تحتاج؟',
    'f.t1': 'طلب عادي', 'f.t2': 'أكثر من 50 بوكس', 'f.t3': 'عقد شركة / طلبات متكررة',
    'f.name': 'اسمك', 'f.company': 'الشركة', 'f.phone': 'الهاتف / واتساب', 'f.email': 'البريد الإلكتروني', 'f.optional': '(اختياري)',
    'f.qty': 'البوكسات', 'f.qtyOpt': '(تقديري، اختياري)', 'f.sum': 'إجمالي البوكسات', 'f.sumNote': 'سعر البوكسات فقط. نؤكد عرض السعر النهائي معك مباشرة.',
    'f.date': 'تاريخ الاجتماع', 'f.time': 'وقت التوصيل', 'f.timeNote': 'يرجى اختيار وقت التوصيل قبل بداية اجتماعك بنصف ساعة إلى ساعة، ليكون كل شيء جاهزًا قبل وصول ضيوفك.', 'f.msg': 'المتطلبات', 'f.msgPh': 'المكان، وقت الاجتماع، شعارك، عدد مرات الاجتماع',
    'ft.tag': 'افتح كل اجتماع بانتباه.', 'ft.credit': 'بعض الصور توضيحية.',

    'clk.pre': 'الساعة الآن {t} في دبي. مطبخنا يبدأ الساعة 6:00.',
    'clk.am': 'الساعة الآن {t} في دبي. مطبخنا يجهّز بوكسات هذا الصباح.',
    'clk.pm': 'الساعة الآن {t} في دبي. مطبخنا يستعد للصباحات القادمة.',
    'clk.eve': 'الساعة الآن {t} في دبي. مطبخنا يبدأ من جديد الساعة 6:00.',
    'clk.mon': 'الساعة الآن {t} في دبي. مطبخنا يبدأ من جديد يوم الاثنين الساعة 6:00.',
    'eta': 'أقرب توصيل: {d}',
    'card.perBox': 'للبوكس', 'card.cur': 'درهم', 'card.kcal': 'سعرة حرارية', 'card.ing': 'المكونات', 'card.select': 'اختر', 'card.selected': 'تم الاختيار',
    'card.label': 'كل بوكس عليه ملصق بالمكونات ومسببات الحساسية. تتوفر نسخة بدون مكسرات عند الطلب.',
    'qty.dec': 'أقل', 'qty.inc': 'أكثر', 'qty.of': 'عدد',
    'sel.boxes': 'بوكس', 'sel.box': 'بوكس',
    'f.submit.standard': 'أرسل الطلب', 'f.submit.other': 'اطلب أن نتصل بك',
    'f.note.auto': 'اخترت أكثر من 50 بوكس، فحوّلنا طلبك إلى طلب كبير. سيتصل بك فريقنا لترتيبه.',
    'f.err.fields': 'يرجى استكمال الحقول المحددة.',
    'f.err.qty': 'يرجى اختيار بوكس واحد على الأقل.',
    'f.err.date': 'يرجى اختيار تاريخ اجتماع بعد 48 ساعة على الأقل من الآن.',
    'f.err.time': 'يرجى اختيار وقت التوصيل.', 'f.timePick': 'اختر الوقت',
    'f.sending': 'جارٍ الإرسال…',
    'ok.standard': 'شكرًا لك. وصلنا طلبك، وسيتواصل معك فريقنا لتأكيد عرض السعر.',
    'ok.other': 'شكرًا لك. سيتواصل معك فريقنا لمناقشة متطلباتك.',
    'f.fail': 'تعذّر إرسال طلبك الآن. أرسله عبر واتساب أو البريد الإلكتروني، وبياناتك جاهزة.',
    'f.failWa': 'أرسل عبر واتساب', 'f.failMail': 'أرسل بالبريد',
    'mail.subj.standard': 'Breakfast order enquiry', 'mail.subj.other': 'Large Order / Corporate Contract Enquiry',
    'wa.hello': 'مرحبًا BFB، أود الحصول على عرض سعر لبوكسات فطور لاجتماع.',
    'k.head': 'طلب جديد من موقع BFB', 'k.type': 'نوع الطلب', 'k.name': 'الاسم', 'k.company': 'الشركة', 'k.phone': 'الهاتف / واتساب',
    'k.email': 'البريد', 'k.boxes': 'البوكسات', 'k.subtotal': 'إجمالي البوكسات', 'k.date': 'تاريخ الاجتماع', 'k.time': 'وقت التوصيل', 'k.msg': 'المتطلبات',
    'lang.btn': 'English', 'lang.aria': 'Switch to English', 'burger': 'القائمة'
  }
};
