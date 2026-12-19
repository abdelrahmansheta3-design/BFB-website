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
    'eta': 'Earliest delivery: {d}',
    'card.perBox': 'per box', 'card.cur': 'AED', 'card.kcal': 'kcal', 'card.ing': 'Ingredients', 'card.select': 'Select', 'card.selected': 'Selected',
    'card.label': 'Every box carries an ingredients and allergens label. A nut-free version is available on request.',
    'qty.dec': 'Fewer', 'qty.inc': 'More', 'qty.of': 'Quantity of',
    'calc.total': '<span>{n} boxes</span> · <span>{p}</span> per visit',
    'calc.note': 'Based on the {type} at {price}. More than 50 boxes? Talk to us and we will plan it with you.',
    'calc.msg': 'Team size: {n} people',
    'custom.done': 'Close the box', 'custom.ready': '✓ Box ready', 'custom.in': 'In the box:', 'custom.empty': 'The box is empty. Pick from the items.',
    'custom.full': 'There are only three side spots. Remove one first.', 'custom.needMain': 'Pick a bread first.', 'custom.line': 'Custom box',
    'f.submit.standard': 'Send enquiry', 'f.submit.other': 'Request a Callback',
    'f.note.auto': 'More than 50 boxes selected, so we switched your enquiry to a large order. Our team will call you to plan it.',
    'f.err.fields': 'Please complete the highlighted fields.',
    'f.err.qty': 'Please choose at least one box, or build your own.',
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
    'nav.how': 'إزاي بتشتغل', 'nav.boxes': 'البوكسات', 'nav.custom': 'صمّم بوكسك', 'nav.order': 'الطلب', 'nav.quote': 'اطلب عرض سعر',
    'hero.chip': 'للوسطاء العقاريين، قبل زيارة المطوّر',
    'hero.title': 'افتح الاجتماع بانتباه، مش بمجاملة.',
    'hero.lead': 'بوكس فطور شخصي لكل فرد في فريق المطوّر، وفيه كارت باسم مشروعك وQR بيشغّل فيلم المشروع قبل ما تتكلم.',
    'hero.cta1': 'اختار بوكسات فريقك', 'hero.cta2': 'شوف إزاي بتشتغل',
    'hero.f1': 'يوصل قبل الاجتماع بـ ٣٠ دقيقة', 'hero.f2': 'متحضّر طازة الصبح نفسه', 'hero.f3': 'كارت وQR باسم مشروعك',
    'hero.ready': '٢٠ بوكس جاهزين ٧:٣٠', 'hero.alt': 'إيدين بيقفلوا بوكس فطور BFB في المطبخ',
    'why.kicker': 'قبل BFB', 'why.title': 'أغلب الزيارات بتبدأ باردة.',
    'why.lead': 'إنت واحد من كذا زيارة مطوّر في يومهم، وتفاصيل المشاريع بتتلخبط بسرعة. الهدية التقليدية مش هتحل ده، لكن إنك توصل للشخص وهو ماسك موبايله أصلًا هو اللي بيفرق.',
    'why.s1': 'من الوسطاء العقاريين بيبدأوا يومهم بمتابعة عملاء.',
    'why.s2': 'من شركات العقارات بتأجل استفسارات بعد الدوام لليوم التالي.',
    'why.s3': 'من الناس بيتفقدوا موبايلهم وهما بياكلوا.',
    'why.bridge': 'وهنا بالظبط <span>QR مشروعك</span> بيوصلهم.',
    'how.kicker': 'إزاي بتشتغل', 'how.title': 'من مطبخنا لموبايل كل فرد في التيم.', 'how.lead': 'صباح واحد، ٤ لحظات. إنت بتركّز على البريفنج، وإحنا بنعمل الباقي.',
    't1.k': 'في مطبخنا', 't1.t': 'الفطور يتحضّر الصبح نفسه.', 't1.p': 'مطبخنا في القوز بيفتح ٦ الصبح. كل بوكس بيتحضّر طازة ويتعبّى بعناية وعليه ملصق بمكوناته.', 't1.alt': 'إيد عليها دقيق فوق عجينة طازة',
    't2.k': 'في الطريق', 't2.t': 'يوصل قبلك بنص ساعة.', 't2.p': 'نوصل لمكان الاجتماع قبل ما يبدأ بـ ٣٠ دقيقة، فكل حاجة تبقى جاهزة لما أول حد يدخل.', 't2.alt': 'بوكس التوست من BFB',
    't3.k': 'الاجتماع بيبدأ', 't3.t': 'كل فرد يلاقي بوكسه مستنيه.', 't3.p': 'جوه كل بوكس كارت باسم مشروعك وQR. مسحة واحدة بكاميرا الموبايل تفتح فيلم المشروع، من غير أي تطبيق.',
    'card.hi': 'صباح الخير من فريق', 'card.proj': 'اسم مشروعك',
    't4.k': 'بعد الاجتماع', 't4.t': 'مشروعك بيمشي معاهم.', 't4.p': 'بعد ما الاجتماع يخلص، فيلم مشروعك لسه على موبايل كل واحد، ويقدر يشاركه بضغطة. مصوّرنا بيصوّر المشروع وإحنا بنجهّز الفيلم.',
    'phone.label': 'موبايل بيعرض فيلم المشروع', 'phone.play': 'شغّل فيلم المشروع', 'phone.s': 'فيلم المشروع · 0:30', 'phone.share': 'شارك', 'phone.views': 'اتشاف ٢٤ مرة',
    'boxes.kicker': 'البوكسات', 'boxes.title': 'اختار البوكس المناسب لفريقك.', 'boxes.lead': 'وجبات فطور متكاملة. بوكس واحد للكل، أو خلطة من التلاتة، أو صمّم بوكسك تحت.',
    'sel.go': 'كمّل للطلب',
    'calc.title': 'بتفكر بحجم الفريق؟', 'calc.lead': 'بوكس لكل فرد. حدد عدد التيم وشوف التكلفة.', 'calc.unit': 'فرد في التيم', 'calc.go': 'اطلب عرض سعر للتيم ده',
    'calc.total': '<span>{n} بوكس</span> · <span>{p}</span> للزيارة',
    'calc.note': 'محسوبة على {type}، {price}. أكتر من 50 بوكس؟ كلمنا نرتبها معاك.',
    'calc.msg': 'عدد التيم: {n} فرد',
    'boxes.bigQ': 'أكتر من 50 بوكس أو طلب متكرر؟', 'boxes.bigA': 'طلب كبير', 'boxes.bigB': 'عقد متكرر',
    'boxes.fine': 'الأسعار للبوكس الواحد. فريقنا بيأكد معاك عرض السعر النهائي.',
    'custom.kicker': 'جديد', 'custom.title': 'صمّم بوكسك.', 'custom.lead': 'اختار العيش والحشو والخضار، و٣ أصناف جانبية، وإضافة، وعصير، وشوف كل حاجة بتنزل في مكانها.',
    'custom.bread': 'العيش', 'custom.fill': 'الحشو', 'custom.veg': 'الخضار', 'custom.any': 'براحتك', 'custom.side': 'الجانبي', 'custom.three': 'لحد ٣', 'custom.extra': 'الإضافة', 'custom.juice': 'العصير', 'custom.one': 'اختار واحد',
    'custom.photos': 'الرسومات دي مؤقتة، وهتتبدل بصور الأكل الحقيقية بعد التصوير.',
    'custom.reset': 'فضّيه', 'custom.add': 'ضيفه لطلبك',
    'custom.done': 'قفّل البوكس', 'custom.ready': '✓ البوكس جاهز', 'custom.in': 'في البوكس:', 'custom.empty': 'البوكس فاضي. اختار من الأصناف.',
    'custom.full': 'فيه ٣ أماكن جانبية بس. شيل صنف الأول.', 'custom.needMain': 'اختار العيش الأول.', 'custom.line': 'بوكس مخصص',
    'order.kicker': 'الطلب', 'order.title': 'سهل تطلب.', 'order.lead': '٣ خطوات، وفريقنا بيأكد معاك كل حاجة بنفسه.',
    'o1.t': 'اختار بوكساتك', 'o1.p': 'بوكس واحد للكل، أو خلطة، أو صمّم بوكسك.',
    'o2.t': 'ابعت التفاصيل', 'o2.p': 'العدد والتاريخ والوقت والمكان واللوجو. مصوّرنا بيتكفّل بفيلم المشروع.',
    'o3.t': 'نأكد ونوصّل', 'o3.p': 'نأكد عرض السعر، ونوصّل قبل الاجتماع بـ ٣٠ دقيقة.',
    'order.dl': '<b>اطلب قبل الاجتماع بـ ٤٨ ساعة على الأقل.</b> من الاتنين للسبت، ٦ الصبح لـ ٣ العصر، من مطبخنا في القوز.',
    'faq.q1': 'قبلها بقد إيه لازم نطلب؟', 'faq.a1': 'على الأقل ٤٨ ساعة قبل الاجتماع، عشان نحضّر الأكل طازة ونطبع الكروت.',
    'faq.q2': 'الكارت والفيلم بيشتغلوا إزاي؟', 'faq.a2': 'ابعتلنا اللوجو واسم المشروع. كل بوكس فيه كارت باسم المشروع وQR، ومصوّرنا بيصوّر المشروع والـ QR بيفتح الفيلم ده.',
    'faq.q3': 'بتوصّلوا فين وإمتى؟', 'faq.a3': 'لمكان الاجتماع في دبي، قبل ما يبدأ بـ ٣٠ دقيقة.',
    'faq.q4': 'المكونات والحساسية؟', 'faq.a4': 'مكونات كل بوكس مكتوبة، وعلى كل بوكس ملصق بالمكونات ومسببات الحساسية. فيه نسخة من غير مكسرات عند الطلب. أحسن ياكلوه خلال ٤ ساعات من التوصيل.',
    'c.kicker': 'تواصل معانا', 'c.title': 'خطّط زيارتك الجاية معانا.', 'c.lead': 'ابعت طلبك أو كلمنا على طول. الطلب بيتأكد بعد ما فريقنا يتكلم معاك.',
    'c.waT': 'واتساب', 'c.mailT': 'إيميل',
    'c.hours': 'من الاتنين للسبت، من ٦ الصبح لـ ٣ العصر · القوز، دبي',
    'f.title': 'طلبك', 'f.type': 'محتاج إيه؟',
    'f.t1': 'طلب عادي', 'f.t2': 'أكتر من 50 بوكس', 'f.t3': 'عقد شركة / طلبات متكررة',
    'f.name': 'اسمك', 'f.company': 'الشركة', 'f.phone': 'الموبايل / واتساب', 'f.email': 'الإيميل', 'f.optional': '(اختياري)',
    'f.qty': 'البوكسات', 'f.qtyOpt': '(تقريبي، اختياري)', 'f.sum': 'إجمالي البوكسات', 'f.sumNote': 'سعر البوكسات بس. بنأكد معاك عرض السعر النهائي.',
    'f.date': 'تاريخ الاجتماع', 'f.time': 'وقت التوصيل', 'f.timeNote': 'اختار وقت التوصيل قبل الاجتماع بنص ساعة لساعة، عشان كل حاجة تبقى جاهزة قبل ما ضيوفك يوصلوا.', 'f.msg': 'المتطلبات', 'f.msgPh': 'المكان، وقت الاجتماع، اللوجو، بتجتمعوا كل قد إيه',
    'ft.tag': 'افتح كل اجتماع بانتباه.', 'ft.credit': 'بعض الصور توضيحية.',

    'eta': 'أقرب توصيل: {d}',
    'card.perBox': 'للبوكس', 'card.cur': 'درهم', 'card.kcal': 'سعرة', 'card.ing': 'المكونات', 'card.select': 'اختار', 'card.selected': 'اتضاف',
    'card.label': 'على كل بوكس ملصق بالمكونات ومسببات الحساسية. فيه نسخة من غير مكسرات عند الطلب.',
    'qty.dec': 'أقل', 'qty.inc': 'أكتر', 'qty.of': 'عدد',
    'f.submit.standard': 'ابعت الطلب', 'f.submit.other': 'اطلب إننا نكلمك',
    'f.note.auto': 'اخترت أكتر من 50 بوكس، فحوّلنا طلبك لطلب كبير. فريقنا هيكلمك يرتبه معاك.',
    'f.err.fields': 'كمّل الخانات اللي متعلّم عليها.',
    'f.err.qty': 'اختار بوكس واحد على الأقل، أو صمّم بوكسك.',
    'f.err.date': 'اختار تاريخ اجتماع بعد ٤٨ ساعة على الأقل من دلوقتي.',
    'f.err.time': 'اختار وقت التوصيل.', 'f.timePick': 'اختار الوقت',
    'f.sending': 'بيتبعت…',
    'ok.standard': 'شكرًا. طلبك وصلنا، وفريقنا هيكلمك يأكد عرض السعر.',
    'ok.other': 'شكرًا. فريقنا هيكلمك يتكلم معاك في طلبك.',
    'f.fail': 'معرفناش نبعت طلبك دلوقتي. ابعته على واتساب أو بالإيميل، وبياناتك جاهزة.',
    'f.failWa': 'ابعت على واتساب', 'f.failMail': 'ابعت بالإيميل',
    'mail.subj.standard': 'Breakfast order enquiry', 'mail.subj.other': 'Large Order / Corporate Contract Enquiry',
    'wa.hello': 'أهلًا BFB، عايز عرض سعر لبوكسات فطور لاجتماع.',
    'k.head': 'طلب جديد من موقع BFB', 'k.type': 'نوع الطلب', 'k.name': 'الاسم', 'k.company': 'الشركة', 'k.phone': 'الموبايل / واتساب',
    'k.email': 'الإيميل', 'k.boxes': 'البوكسات', 'k.subtotal': 'إجمالي البوكسات', 'k.date': 'تاريخ الاجتماع', 'k.time': 'وقت التوصيل', 'k.msg': 'المتطلبات',
    'lang.btn': 'English', 'lang.aria': 'Switch to English', 'burger': 'القائمة'
  }
};
