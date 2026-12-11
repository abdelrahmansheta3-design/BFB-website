# ملاحظات معلّقة — BFB Cashier

ملاحظات اتقالت واتفق إنها تتسجل بس مش تتنفذ لحد ما يُطلب صراحةً. أي سيشن/جلسة جديدة تقرا الملف ده الأول.

## ١. طلب سريع (QuickOrder.jsx)
- [ ] البوكسات تتاخد من الموجود فعلاً (مش تنشئ بوكس جديد) — موجودة بالفعل، أتأكد إنها واضحة بصريًا.
- [ ] خانة "نسبة الخصم %" في فورم الطلب السريع والفورم الكامل.
- [ ] "آجل" تبقى تيك/Checkbox تقدر تحطه مع أي طريقة دفع (كاش آجل، تحويل آجل، شيك آجل) — مش اختيار منفصل زي دلوقتي (في الحال / آجل).
- [ ] أوردر متكرر لنفس العميل على أيام متعددة بعدد مختلف كل يوم (مثال: بريفينج أسبوع، ٥ أيام، كل يوم عدد مختلف). الاقتراح المتفق عليه: "قالب أسبوعي" يختار فيه الأيام + العدد لكل يوم، فينشئ عدة أوردرات دفعة واحدة (مش أوردر واحد ممتد).

## ٢. اللغة الإنجليزية (i18n)
- تم: البنية التحتية (`lib/i18n.jsx`)، النافيجيشن، Login، Today، Orders (الليست).
- باقي: باقي الصفحات (Customers, Suppliers, Expenses, Inventory, HR, Team, Settings, Reports, Closing, DayClose, Stocktake, Recipes, Dues, Labels, QuickOrder, Leads) + قواميس util.js (STATUS/ROLE/PAY/UNIT/CAT...).

## ٣. ربط الموقع بالـCRM / Sales section + n8n
الاتفاق: Gemini هيبني workflows الـn8n نفسها (البحث، الـLinkedIn/Instantly outreach، المحتوى). أنا هبني الداتابيز + الـEndpoints اللي n8n هيكلّمها، هنا في نفس المشروع (مش بروجكت جديد).

الخطة المتفق عليها (بالترتيب):
1. توسيع جدول `leads` ليبقى Pipeline حقيقي: شركة (company) + أكتر من جهة اتصال لنفس الشركة + تاريخ تغييرات المرحلة (stage history) + حقول الـAgents (`outreach_status`, `research_context`, `generated_subject`, `generated_body`, `next_action`, `next_action_due_date`, `assigned_to`, `loss_reason`, `quote_amount`, `event_date`, `expected_headcount`).
2. طبقة ربط n8n: Edge Functions مخصصة بسر مشترك (زي نمط `CRON_SECRET` الموجود) — مش تسليم service_role key مباشر لـn8n:
   - endpoint لـn8n يكتب Leads جديدة (Research Agent).
   - endpoint لـn8n يقرا الـLeads مع فلتر "مش في Conversation/Paused/مخصص لمستر عبدالله" (anti-collision قبل الـOutreach).
   - Webhook: لما حالة outreach_status تتغيّر لـ"Approved" في الواجهة → يتبعت لـn8n (Outreach Agent يبدأ).
   - Webhook: لما أوردر يتسجّل "Delivered" في تقفيل اليوم → يتبعت لـn8n (متابعة بعد ٢٤ ساعة).
   - endpoint يرجّع أرقام اليوم (مبيعات، بوكسات، هالك) للـDaily Report Agent (٥ العصر).
3. Quotations (عروض أسعار بـPDF، شعار BFB، VAT) — تحسين حقيقي مش موجود، هنعمله بعد الـPipeline.
4. **مؤجّل/مش هنعمله دلوقتي** (تكرار مع الموجود فعلاً في نظام الكاشير): نظام Production/Delivery/Purchase Orders منفصل، لوحة تنفيذية (Dashboard) منفصلة، ٧ أدوار مستخدمين. ده كله موجود بصورة مكافئة في الكاشير (الأوردرات، النهاردة، الموردين، المصروفات، الأرباح والخسائر) ومش محتاج يتكرر كـ"نظام CRM" منفصل حاليًا بحجم الفريق ده.

## ٤. إلغاء الباقات والخصومات المختلطة (قرار عمل متفق عليه)
- شيل خاصية "باقات الشركات" (١٥/٣٠/٤٥/٦٠ موظف بسعر ثابت) من فورم الأوردر الجديد والطلب السريع.
- الاعتماد على السعر الرسمي للبوكس بس، وأي سعر خاص لعميل كبير يتحط يدوي بدون خاصية ثابتة.

## ٥. أمور تقنية صغيرة
- `payment-reminders` edge function: الكود فيه التعديلات (CRON_SECRET + dedupe) بس **لسه مش منشور (deployed)** فعليًا — يحتاج `supabase functions deploy` أو نفس أسلوب النشر اللي استخدمناه للـ`new-lead` (POST JSON لـ `/v1/projects/{ref}/functions`)، + إضافة أسرار `CRON_SECRET`/`REMINDER_FROM` وربطه بجدولة (cron) فعلية لو مطلوب.
