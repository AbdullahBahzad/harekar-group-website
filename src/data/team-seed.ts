/**
 * Harekar's team as published on harekargroup.com/our_team (December 2026),
 * in English, Kurdish and Arabic, used once to fill the Team station in the
 * admin ("Add the team from harekargroup.com"). After that, the team lives in
 * the database and is edited in the admin; this file is not read again.
 *
 * Photos are in public/team. A text is paragraphs separated by a blank line;
 * a paragraph whose first line is a question shows that line as a heading.
 */
export type TeamSeed = {
  photo: string;
  /** The chairman: shown first, with his message beside his photo. */
  lead: boolean;
  nameEn: string; nameKu: string; nameAr: string;
  titleEn: string; titleKu: string; titleAr: string;
  bioEn: string; bioKu: string; bioAr: string;
};

export const TEAM_SEED: TeamSeed[] = [
  {
    "photo": "hunar",
    "lead": true,
    "nameEn": "Huner Saleh",
    "nameKu": "هونەر ساڵح",
    "nameAr": "هونر صالح",
    "titleEn": "Chairman",
    "titleKu": "سەرۆکی ئەنجوومەنی بەڕێوەبەرایەتی",
    "titleAr": "رئيس مجلس الإدارة",
    "bioEn": "Dear esteemed partners, colleagues and friends\n\nIt is with great pride and enthusiasm that I am addressing you on behalf of Harekar Group. As the Chairman, I am honored to lead this exceptional team of dedicated individuals who form the backbone of our organization.\n\nAt Harekar Group, our journey has been defined by a persistent commitment to excellence and a relentless pursuit of innovation. From our humble beginnings to our current standing as a multifaceted entity. We take immense pride in the robust security solutions we provide across the Kurdistan Region of Iraq. Our ventures in civil work, Fuel Transport and general trading concrete our versatility and ability to deliver beyond expectations. Central to our success is not only the quality of our services but also the cohesive spirit of our team. Each member, from our skilled professional operations team to our administrative staff, plays an indispensable role in our collective achievements. Such collaborative efforts set us apart and define the essence of Harekar Group. Rest assured that our commitment to excellence remains unwavering while we continue to evolve and expand our horizons. We are steadfast in our pursuit of new opportunities, fueled by the passion to exceed industry standards and set new benchmarks. Extend my deepest gratitude to our clients, partners and the incredible team at Harekar Group. Together, we have built a legacy of trust, innovation and success. I am excited about the endless possibilities that are ahead.\n\nThank you for being part of our journey.",
    "bioKu": "هاوبەشە بەڕێزەکان، هاوکاران و هاوڕێیانی خۆشەویست\n\nبە شانازی و جۆش و خرۆشێکی زۆر قسە دەکەم بە ناوی گروپی هاریکار. وەک سەرۆک، شانازی دەکەم بە سەرکردایەتی ئەم تیمەی ناوازەی دڵسۆز کە بنەمای ڕێکخراوەکەمان پێکدەهێنن.\n\nلە گروپی هاریکار، گەشتەکەمان بە پابەندبوونێکی بەردەوام بە نایابی و بەدواداچوونی بێوچان بۆ داهێنان پێناسە کراوە. لە دەستپێکی سادەمانەوە تا پێگەی ئێستامان وەک قەوارەیەکی فرەلایەن. ئێمە زۆر شانازی بەو چارەسەرە ئەمنیانە دەکەین کە لە هەرێمی کوردستانی عێراقدا پێشکەشی دەکەین . پڕۆژەکانمان لە کاری مەدەنی و گواستنەوەی سووتەمەنی و بازرگانی گشتی توانای زۆرمان بۆ گەیاندن زیاتر لە پێشبینیەکان بەرجەستە دەکات . گرنگی سەرەکی سەرکەوتنمان تەنها کوالیتی خزمەتگوزاریەکانمان نییە، بەڵکو ڕۆحی پێکەوەژیانی تیمەکەمانە. هەر ئەندامێک، لە تیمی کارپێکردنی پیشەیی شارەزامانەوە تا ستافی کارگێڕیمان، ڕۆڵێکی گرنگ دەگێڕێت لە دەستکەوتە کۆمەڵایەتییەکانمان .ئەم هەوڵە هاوبەشانە ئێمە جیا دەکاتەوە و جەوهەری گروپی هاریکار پێناسە دەکات. ‎دڵنیابە کە پابەندبوونمان بە نایابی نەگۆڕە لە کاتێکدا ئێمە بەردەوام دەبین لە پەرەسەندن و فراوانکردنی ئاسۆکانمان. ‎ئێمە بەردەوام دەبین لە گەڕان بەدوای دەرفەتی نوێ، بە پەرۆشی تێپەڕاندنی ستانداردەکانی پیشەسازی و دانانی پێوەری نوێ. سوپاسگوزاری قووڵی خۆم ئاراستەی کڕیارەکانمان، هاوبەشەکانمان و تیمە نایابەکانی گروپی هاریکار دەکەین. پێکەوە، میراتێکی متمانە، داهێنان و سەرکەوتنمان بنیات ناوە. من دڵخۆشم بەو ئەگەرە بێکۆتایانەی کە لە پێشەوەن .سوپاس بۆ ئەوەی بەشدارن لە گەشتەکەمان.\n\nسوپاس بۆ ئەوەی بەشدارن لە گەشتەکەمان.",
    "bioAr": "أعزائي الشركاء والزملاء والأصدقاء\n\nبكل فخر وحماس أخاطبكم نيابة عن مجموعة هاريكار. بصفتي رئيس مجلس الإدارة، أتشرف بقيادة هذا الفريق الاستثنائي من الأفراد المخلصين الذين يشكلون العمود الفقري لمؤسستنا.\n\nلقد تم تعريف رحلتنا في مجموعة هاريكار بالتزام دائم بالتميز والسعي المستمر للابتكار. من بداياتنا المتواضعة إلى مكانتنا الحالية ككيان متعدد التخصصات. نفخر كثيرًا بالحلول الأمنية القوية التي نقدمها في إقليم كردستان العراق. تؤكد مشاريعنا في العمل المدني ونقل الوقود والتجارة العامة على تنوعنا وقدرتنا على تقديم ما يتجاوز التوقعات. يشكل التماسك بين أعضاء فريقنا أحد أهم عوامل نجاحنا، حيث يلعب كل فرد، من المهنيين المهرة إلى الموظفين الإداريين، دورًا لا غنى عنه في إنجازاتنا الجماعية. هذه الجهود التعاونية تميزنا وتجسد جوهر مجموعة هاريكار. نؤكد أن التزامنا بالتميز لا يتزعزع بينما نواصل التطور وتوسيع آفاقنا. نحن ثابتون في سَعينا نحو الفرص الجديدة، مدفوعين بالشغف لتجاوز معايير الصناعة ووضع معايير جديدة. أُعبر عن أعمق امتناني لعملائنا وشركائنا والفريق الرائع في مجموعة هاريكار. معًا، بنينا إرثًا من الثقة والابتكار والنجاح. أنا متحمس للإمكانات التي تنتظرنا.\n\nشكرًا لكم على كونكم جزءًا من رحلتنا."
  },
  {
    "photo": "zrar",
    "lead": false,
    "nameEn": "Zrar Ahmed",
    "nameKu": "زرار ئەحمەد",
    "nameAr": "زرار أحمد",
    "titleEn": "CEO",
    "titleKu": "بەڕێوەبەری جێبەجێکار",
    "titleAr": "المدير التنفيذي العام",
    "bioEn": "Can you describe a moment when you felt particularly proud to be part of the Harekar team?\nOne moment that stands out to me is when I truly felt the strength of our cohesive team. My colleagues consistently go above and beyond to achieve Harekar's vision and mission. Witnessing our effective collaboration and the collective effort to elevate Harekar to its highest potential made me incredibly proud to be part of this team.\n\nWhat has been your most memorable success at Harekar?\nMy most memorable success at Harekar was when I received heartfelt appreciation from my clients. Their expressions of happiness and satisfaction with our services were deeply rewarding. Knowing that our efforts made a positive impact on their experience was a moment of great pride for me.",
    "bioKu": "ئایا دەتوانیت باسی ساتێک بکەیت کە هەستت بە شانازییەکی تایبەت کرد کە بەشێکیت لە تیمی هاریکار؟\nساتێک کە بۆ من جیاوازە، ئەو کاتەیە کە بەڕاستی هەستم بە هێزی تیمە یەکگرتووەکەمان کرد. هاوکارەکانم بەردەوام لە سەرەوە و لەوە زیاتر دەڕۆن بۆ گەیشتن بە دید و ئەرکی هاریکار. شایەتحاڵی هاوکاری کاریگەرمان و هەوڵە بەکۆمەڵەکانمان بۆ بەرزکردنەوەی هاریکار بۆ بەرزترین تواناکانی، شانازییەکی ناباوەری کردم کە بەشێکم لەم تیمە.\n\nلەبیرنەکراوترین سەرکەوتنت لە هاریکار چی بووە؟\nلەبیرنەکراوترین سەرکەوتنم لە هاریکار کاتێک بوو کە لە دڵەوە پێزانینم لەلایەن موکلەکانمەوە وەرگرت. دەربڕینی خۆشی و ڕەزامەندییان لە خزمەتەکانمان بە قووڵی پاداشتێکی زۆری هەبوو. زانینی ئەوەی کە هەوڵەکانمان کاریگەری ئەرێنییان لەسەر ئەزموونەکەیان هەبووە، ساتێکی شانازییەکی گەورە بوو بۆ من.",
    "bioAr": "هل يمكنك وصف لحظة شعرت فيها بالفخر لكونك جزءًا من فريق هاريكار؟\nإحدى اللحظات التي تبرز في ذاكرتي هي عندما شعرت حقًا بقوة فريقنا المتماسك. زملائي دائمًا يبذلون جهدًا إضافيًا لتحقيق رؤية ومهمة هاريكار. رؤية تعاوننا الفعّال والجهود الجماعية لرفع هاريكار إلى أعلى إمكاناته جعلتني أشعر بفخر كبير لكوني جزءًا من هذا الفريق\n\nما هو نجاحك الأكثر تميزًا في هاريكار؟\nأكثر نجاح لا يُنسى بالنسبة لي في هاريكار كان عندما تلقيت تقديرًا صادقًا من عملائنا. كانت تعبيراتهم عن السعادة والرضا عن خدماتنا مجزية للغاية. معرفة أن جهودنا كان لها تأثير إيجابي على تجربتهم كانت لحظة فخر كبيرة بالنسبة لي."
  },
  {
    "photo": "ahmad_m",
    "lead": false,
    "nameEn": "Ahmed M. Sadik",
    "nameKu": "ئەحمەد صادق",
    "nameAr": "أحمد صادق",
    "titleEn": "CCO",
    "titleKu": "بەڕێوەبەری بازرگانی",
    "titleAr": "المدير التنفيذي التجاري",
    "bioEn": "Can you tell us a bit about your background and what brought you to Harekar?\nMy name is Ahmed M. Sadik. Born in Kurdistan and raised in the Netherlands, I've spent the last eight years working in Kurdistan's private security sector. My journey to Harekar was driven by my skills and commitment to integrity.\n\nWhat is your role at Harekar and what do you enjoy most about it?\nAs the Chief Compliance Officer (CCO) at Harekar, I assure you that we adhere to the highest regulatory and ethical standards. I also lead Business Development, focusing on growth and representing our company. I enjoy showcasing Harekar's excellence and dedication, making a tangible impact on its success.",
    "bioKu": "دەتوانی کەمێک باسی پێشینەی خۆتمان بۆ بکەیت و چی تۆی گەیاندە هاریکار؟\nمن ناوم ئەحمەد م.سادیکە. لە کوردستان لەدایک بووم و لە هۆڵەندا گەورە بووم، هەشت ساڵی ڕابردووم لە کەرتی ئاسایشی تایبەتی کوردستاندا کارم کردووە. گەشتەکەم بۆ هاریکار بەهۆی لێهاتوویی و پابەندبوونم بە دەستپاکییەوە بوو.\n\nڕۆڵت لە هاریکار چییە و زیاتر چێژ لە چی وەردەگریت؟\nوەک بەرپرسی سەرەکی پابەندبوون (CCO) لە هاریکار، دڵنیاتان دەکەمەوە کە ئێمە پابەندین بە بەرزترین ستانداردە ڕێکخراوەیی و ئەخلاقییەکان. هەروەها سەرکردایەتی گەشەپێدانی بازرگانی دەکەم، گرنگی بە گەشەکردن و نوێنەرایەتی کۆمپانیاکەمان دەکەم. چێژ لە نمایشکردنی نایابی و خۆبەخشی هاریکار وەردەگرم، کاریگەرییەکی بەرجەستە لەسەر سەرکەوتنەکانی دروست دەکەم.",
    "bioAr": "هل يمكنك إخبارنا قليلاً عن خلفيتك وما الذي قادك إلى هاريكار؟\nانا احمد صادق، وُلدت في كردستان ونشأت في هولندا، وأمضيت السنوات الثماني الماضية في قطاع الأمن الخاص في كردستان.ان ما قادني للعمل في هاريكار هي مهاراتي والتزامي بالنزاهة.\n\nما هو دورك في هاريكار وما الذي تستمتع به أكثر في عملك؟\nبصفتي الرئيس التنفيذي للامتثال (CCO) في هاريكار، أضمن التزامنا بأعلى المعايير التنظيمية والأخلاقية. كما أقود تطوير الأعمال، مع التركيز على النمو وتمثيل شركتنا. أستمتع بإبراز تميز هاريكار والتزامها، مما يحقق تأثيرًا ملموسًا على نجاحها."
  },
  {
    "photo": "farhad",
    "lead": false,
    "nameEn": "Farhad Khaleel",
    "nameKu": "فەرهاد خەلیل",
    "nameAr": "فرهاد خليل",
    "titleEn": "CFO",
    "titleKu": "بەڕێوەبەری دارایی",
    "titleAr": "المدير التنفيذي المالي",
    "bioEn": "Can you tell us a bit about your background and what brought you to Harekar?\nWith over 13 years of experience in finance and strategic financial management, I bring a comprehensive approach to my role as Chief Financial Officer at Harekar. My academic background, including a bachelor’s in financial & accounting Techniques and an Executive MBA, has equipped me with strong financial principles and management strategies. Joining Harekar was a perfect fit, allowing me to apply my expertise in financial analysis and strategic planning to a reputable and growing organization in Kurdistan.\n\nWhat is your role at Harekar and what do you enjoy most about it?\nAs the Chief Financial Officer at Harekar, I oversee financial operations, including budgeting, forecasting and financial reporting, while ensuring compliance and managing payroll. I focus on aligning our financial practices with international standards and maintaining transparency. What I enjoy most is using financial data to inform business decisions and drive the organization forward, supporting the executive team with high-quality financial insights.",
    "bioKu": "دەتوانی کەمێک باسی پێشینەی خۆتمان بۆ بکەیت و چی تۆی گەیاندە هاریکار؟\nبە ئەزموونی زیاتر لە 13ساڵ لە بواری دارایی و بەڕێوەبردنی دارایی ستراتیژی، ڕێبازێکی گشتگیر دەهێنم بۆ ڕۆڵی خۆم وەک بەرپرسی سەرەکی دارایی لە هاریکار. پێشینەی ئەکادیمیم، لەوانەش بەکالۆریۆس لە تەکنیکەکانی دارایی و ژمێریاری و MBAی جێبەجێکار، بنەما داراییە بەهێزەکان و ستراتیژییەکانی بەڕێوەبردنم بۆ تەیار کردووە. پەیوەندیکردن بە هاریکارەوە گونجاویەکی تەواو بوو، ڕێگەی پێدام شارەزایی خۆم لە شیکاری دارایی و پلاندانانی ستراتیژیدا بۆ ڕێکخراوێکی بەناوبانگ و گەشەسەندوو لە کوردستاندا بەکاربهێنم.\n\nڕۆڵت لە هاریکار چییە و زیاتر چێژ لە چی وەردەگریت؟\nوەک بەرپرسی سەرەکی دارایی لە هاریکار، سەرپەرشتی کارە داراییەکان دەکەم، لەوانەش بودجەکردن، پێشبینیکردن و ڕاپۆرتکردنی دارایی، لە هەمان کاتدا دڵنیابوون لە پابەندبوون و بەڕێوەبردنی مووچە. من سەرنج دەدەم لەسەر هاوتەریبکردنی پراکتیزە داراییەکانمان لەگەڵ ستانداردە نێودەوڵەتییەکان و پاراستنی شەفافیەت. ئەوەی زۆر حەزم لێیە بەکارهێنانی داتا داراییەکانە بۆ ئاگادارکردنەوەی بڕیارەکانی بازرگانی و بەرەوپێشبردنی ڕێکخراوەکە، پشتگیریکردنی تیمی جێبەجێکار بە تێڕوانینە داراییە کوالیتی بەرزەکان.",
    "bioAr": "هل يمكنك إخبارنا قليلاً عن خلفيتك وما الذي قادك إلى هاريكار؟\nمع أكثر من 13 عامًا من الخبرة في الإدارة المالية والاستراتيجية، أتبنى نهجًا شاملاً في دوري كمدير مالي في هاريكار. ساعدني تعليمي، بما في ذلك درجة البكالوريوس في تقنيات المالية والمحاسبة وماجستير إدارة الأعمال التنفيذي، في اكتساب مبادئ مالية قوية واستراتيجيات إدارية. كان الانضمام إلى هاريكار مناسبًا تمامًا، مما أتاح لي فرصة تطبيق خبرتي في التحليل المالي والتخطيط الاستراتيجي في مؤسسة محترمة ومتنامية في كردستان.\n\nما هو دورك في هاريكار وما الذي تستمتع به أكثر في عملك؟\nبصفتي المدير المالي في هاريكار، أشرف على العمليات المالية، بما في ذلك إعداد الميزانيات والتنبؤات والتقارير المالية، مع ضمان الامتثال وإدارة الرواتب. أركز على مواءمة ممارساتنا المالية مع المعايير الدولية والحفاظ على الشفافية. أكثر ما أستمتع به هو استخدام البيانات المالية لتوجيه قرارات الأعمال ودفع المنظمة إلى الأمام، ودعم الفريق التنفيذي برؤى مالية عالية الجودة."
  },
  {
    "photo": "ahmed_afandi",
    "lead": false,
    "nameEn": "Ahmed Afandi",
    "nameKu": "ئەحمەد ئەفەندی",
    "nameAr": "أحمد أفندي",
    "titleEn": "Operations Director",
    "titleKu": "بەڕێوەبەری ئۆپەراسیۆنەکان",
    "titleAr": "مدير العمليات",
    "bioEn": "What is your role at Harekar and what do you enjoy most about it?\nAs the Operations Director at Harekar, I oversee security measures for projects, coordinate personnel assignments and manage client contracts and interactions. I enjoy working with a skilled team, facing unique challenges daily and applying problem-solving skills. The fast pace and responsibility of protecting people and assets, while building strong client relationships, are what I thrive on.\n\nWhat has been your most memorable success at Harekar?\nMy most memorable success at Harekar was when I successfully coordinated a complex security operation for a high-profile client. The operation required meticulous planning and seamless execution and the client's satisfaction and appreciation were immensely rewarding. This experience highlighted the strength of our team and our ability to adapt and excel under challenging circumstances.",
    "bioKu": "ڕۆڵت لە هاریکار چییە و زیاتر چێژ لە چی وەردەگریت؟\nوەک بەڕێوەبەری ئۆپەراسیۆنەکان لە هاریکار، سەرپەرشتی ڕێوشوێنە ئەمنییەکان دەکەم بۆ پڕۆژەکان، هەماهەنگیکردنی ئەرکەکانی کارمەندان، و بەڕێوەبردنی گرێبەست و کارلێکەکانی کڕیار. چێژ لە کارکردن لەگەڵ تیمێکی لێهاتوو وەردەگرم، ڕۆژانە ڕووبەڕووی ئاستەنگی ناوازە دەبمەوە و کارامەییەکانی چارەسەرکردنی کێشەکان بەکاردەهێنم. خێرایی خێرا و بەرپرسیارێتی پاراستنی خەڵک و سەروەت و سامان، لە هەمان کاتدا دروستکردنی پەیوەندی بەهێزی موکل، ئەوەیە کە من لەسەری گەشە دەکەم.\n\nلەبیرنەکراوترین سەرکەوتنت لە هاریکار چی بووە؟\nلەبیرنەکراوترین سەرکەوتنم لە هاریکار کاتێک بوو کە بە سەرکەوتوویی ئۆپەراسیۆنێکی ئەمنی ئاڵۆزم بۆ موکلێکی باڵا ڕێکخست. ئۆپەراسیۆنەکە پێویستی بە پلاندانانی ورد و جێبەجێکردنی بێ کێشە هەبوو و ڕەزامەندی و پێزانینی موکلەکەش پاداشتێکی بێئەندازە بوو. ئەم ئەزموونە تیشکی خستە سەر هێزی تیمەکەمان و توانای خۆمان بۆ گونجاندن و سەرکەوتن لە ژێر بارودۆخێکی سەختدا.",
    "bioAr": "ما هو دورك في هاريكار وما الذي تستمتع به أكثر في عملك؟\nبصفتي مدير العمليات في هاريكار، أشرف على تدابير الأمان للمشاريع، وأنسق مهام الأفراد، وأدير عقود العملاء وتفاعلاتهم. أستمتع بالعمل مع فريق محترف، ومواجهة التحديات الفريدة يوميًا، وتطبيق مهارات حل المشكلات. السرعة والمسؤولية في حماية الأفراد والأصول، مع بناء علاقات قوية مع العملاء، هي ما يجعلني متحمسًا.\n\nما هو نجاحك الأكثر تميزًا في هاريكار؟\nنجاحي الأكثر تميزًا في هاريكار كان عندما نجحت في تنسيق عملية أمنية معقدة لعميل بارز. تطلبت العملية تخطيطًا دقيقًا وتنفيذًا سلسًا، وكان رضا العميل وتقديره مجزيًا للغاية. سلطت هذه التجربة الضوء على قوة فريقنا وقدرتنا على التكيف والتفوق في الظروف الصعبة."
  },
  {
    "photo": "maroof",
    "lead": false,
    "nameEn": "Maaroof Rasool",
    "nameKu": "معروف ڕەسوول",
    "nameAr": "معروف رسول",
    "titleEn": "HSSE / OPS Manager",
    "titleKu": "بەڕێوەبەری HSE و ئۆپەرەیشنەکان",
    "titleAr": "مدير الصحة والسلامة والبيئة / العمليات",
    "bioEn": "What is your role at Harekar and what do you enjoy most about it?\nAt Harekar, I serve as both HSE Manager and Operations Manager, ensuring efficiency and safety. As Operations Manager, I oversee security team operations, implement protocols and safeguard assets. This role requires strong leadership and team coordination. As HSE Manager, I develop safety programs, ensure compliance and conduct risk assessments. My goal is to foster a culture of safety and continuous improvement. With a background in security, logistics and client management across Iraq, I bring strong leadership and operational oversight. My multilingual abilities (Kurdish, English and Arabic) enable effective coordination with clients, making me an asset to the team.\n\nWhat has been your most memorable success at Harekar?\nMy most memorable success at Harekar was when I successfully implemented a comprehensive safety program that significantly reduced workplace incidents. This achievement required meticulous planning, thorough risk assessments and effective training sessions. Seeing the positive impact on the team's safety and well-being was incredibly rewarding and reinforced the importance of proactive safety measures.",
    "bioKu": "ڕۆڵت لە هەرێکار چییە و زیاتر چێژ لە چی وەردەگریت؟\nلە هارێکار، من وەک هەردوو بەڕێوەبەری HSE و بەڕێوەبەری کارەکان کاردەکەم، دڵنیابوون لە کارایی و سەلامەتی. وەک بەڕێوەبەری کارەکان، سەرپەرشتی کارەکانی تیمی ئاسایش دەکەم، پرۆتۆکۆڵەکان جێبەجێ دەکەم و سەروەت و سامانەکان دەپارێزم. ئەم ڕۆڵە پێویستی بە سەرکردایەتییەکی بەهێز و هەماهەنگی تیم هەیە. وەک بەڕێوەبەری HSE، من بەرنامەکانی سەلامەتی پەرەپێدەدەم، دڵنیا دەبم لە پابەندبوون، و هەڵسەنگاندنی مەترسییەکان ئەنجام دەدەم. ئامانجم پەروەردەکردنی کلتوری سەلامەتی و باشترکردنی بەردەوامە. بە باکگراوندێک لە بواری ئاسایش و لۆجستی و بەڕێوەبردنی موکل لە سەرانسەری عێراق، سەرکردایەتییەکی بەهێز و چاودێری ئۆپەراسیۆنەکان دەهێنم. توانا فرە زمانەکانم (کوردی، ئینگلیزی، و عەرەبی) هەماهەنگی کاریگەر لەگەڵ کڕیارەکانم دەکات، ئەمەش وا دەکات ببێتە سەرمایەیەک بۆ تیمەکە.\n\nلەبیرنەکراوترین سەرکەوتنت لە هەرێکار چی بووە؟\nلەبیرنەکراوترین سەرکەوتنم لە هەرێکار کاتێک بوو کە بە سەرکەوتوویی بەرنامەیەکی سەلامەتی گشتگیرم جێبەجێ کرد کە ڕووداوەکانی شوێنی کارم بە شێوەیەکی بەرچاو کەمکردەوە. ئەم دەستکەوتە پێویستی بە پلاندانانی ورد، هەڵسەنگاندنی مەترسی ورد و کۆبوونەوەی ڕاهێنانی کاریگەر بوو. بینینی کاریگەری ئەرێنی لەسەر سەلامەتی و خۆشگوزەرانی تیمەکە بە شێوەیەکی ناباوەر پاداشتێکی زۆری هەبوو و گرنگی ڕێوشوێنی سەلامەتی چالاکانەی بەهێزتر کرد.",
    "bioAr": "ما هو دورك في هاريكار وما الذي تستمتع به أكثر في عملك؟\nفي هاريكار، أعمل كمدير للصحة والسلامة والبيئة وكذلك مدير العمليات، حيث أضمن الكفاءة والسلامة. كمدير للعمليات، أشرف على عمليات فرق الأمن، وأطبق البروتوكولات، وأحمي الأصول. يتطلب هذا الدور قيادة قوية وتنسيقًا فعالًا للفريق. كمدير للصحة والسلامة والبيئة، أطور برامج السلامة، وأضمن الامتثال، وأجري تقييمات المخاطر. هدفي هو تعزيز ثقافة السلامة والتحسين المستمر. بفضل خبرتي في الأمن واللوجستيات وإدارة العملاء في جميع أنحاء العراق، أقدم قيادة قوية وإشرافًا تشغيليًا. تمكنني مهاراتي اللغوية (الكردية والإنجليزية والعربية) من التنسيق الفعال مع العملاء، مما يجعلني إضافة قيمة للفريق.\n\nما هو نجاحك الأكثر تميزًا في هاريكار؟\nنجاحي الأكثر تميزًا في هاريكار كان عندما نفذت بنجاح برنامج سلامة شامل قلل بشكل كبير من الحوادث في مكان العمل. تطلب هذا الإنجاز تخطيطًا دقيقًا، وتقييمات مخاطر شاملة، وجلسات تدريب فعالة. رؤية التأثير الإيجابي على سلامة الفريق ورفاهيته كانت مجزية للغاية وعززت أهمية تدابير السلامة الاستباقية."
  },
  {
    "photo": "rasan",
    "lead": false,
    "nameEn": "Rasan Murad",
    "nameKu": "رەسەن موراد",
    "nameAr": "رسن مراد",
    "titleEn": "HR",
    "titleKu": "سەرچاوە مرۆییەکان",
    "titleAr": "الموارد البشرية",
    "bioEn": "How has your work at Harekar made a difference for our clients?\nMy work has significantly improved the accuracy of recording social security names, ensuring that daily entries are correctly registered. This meticulous attention to detail prevents major issues and provides reliable service to our clients.\n\nCan you describe a moment when you felt particularly proud to be part of the Harekar team?\nOne moment that stands out is when I first joined Harekar. Initially, I doubted my suitability due to the team's experience and professionalism. However, they quickly embraced me, valued my input and gave me the space to make decisions. This made me feel proud to have a voice in the company.",
    "bioKu": "چۆن کارەکانتان لە هاریکار جیاوازی بۆ موکلەکانمان دروست کردووە؟\nکارەکانم بە شێوەیەکی بەرچاو وردی تۆمارکردنی ناوی ئاسایشی کۆمەڵایەتی باشتر کردووە، دڵنیابوون لەوەی کە ڕۆژانە بە شێوەیەکی دروست تۆمار دەکرێن. ئەم گرنگیدانە وردە بە وردەکارییەکان ڕێگری دەکات لە پرسە سەرەکییەکان و خزمەتگوزارییەکی جێی متمانە پێشکەش بە کڕیارەکانمان دەکات.\n\nئایا دەتوانیت باسی ساتێک بکەیت کە هەستت بە شانازییەکی تایبەت کرد کە بەشێکیت لە تیمی هاریکار؟\nساتێک کە دیارە ئەو کاتەیە کە بۆ یەکەمجار پەیوەندیم بە هاریکارەوە کرد. سەرەتا بەهۆی ئەزموون و پیشەیی تیمەکەوە گومانم لە گونجاوی خۆم هەبوو. بەڵام بە خێرایی لە باوەشیان گرتم و بەهایان بە زانیارییەکانم دا و فەزای بڕیاریان پێدام. ئەمەش وای لێکردم هەست بە شانازی بکەم کە دەنگم لە کۆمپانیاکەدا هەیە.",
    "bioAr": "كيف أحدث عملك في هاريكار فرقًا لعملائنا؟\nعملنا حسن بشكل كبير دقة تسجيل أسماء الضمان الاجتماعي، مما يضمن تسجيل الإدخالات اليومية بشكل صحيح. هذا الاهتمام الدقيق بالتفاصيل يمنع المشكلات الكبيرة ويوفر خدمة موثوقة لعملائنا.\n\nهل يمكنك وصف لحظة شعرت فيها بالفخر لكونك جزءًا من فريق هاريكار؟\nإحدى اللحظات التي تبرز بالنسبة لي كانت عندما انضممت لأول مرة إلى هاريكار. في البداية، شككت في مدى ملاءمتي بسبب خبرة الفريق واحترافيتهم. لكنهم سرعان ما رحبوا بي، وقيموا مدخلاتي، ومنحوني مساحة لاتخاذ القرارات. جعلني هذا أشعر بالفخر لكوني لي صوت داخل الشركة."
  }
];
