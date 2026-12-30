/*
 * GrindPash bot — Cloudflare Worker.
 * Отвечает на /start приветствием с кнопкой «Зайти на ферму»,
 * на остальные сообщения — короткими фразами тренера.
 * /bc — общая база штрихкодов (нужна KV-привязка с именем BC).
 * Токен бота НЕ хранится в коде: он задаётся в Cloudflare как секрет BOT_TOKEN.
 * Деплой: Cloudflare Workers Builds собирает папку bot из GitHub (spash4/grindpash, ветка main) при каждом push.
 * После деплоя один раз открыть https://<адрес-воркера>/setup — бот подключится.
 */
const APP_URL = 'https://spash4.github.io/grindpash/';
const PHOTO_URL = 'https://spash4.github.io/grindpash/bot/welcome.jpg';
const CHANNEL_URL = 'https://t.me/grindpash';

/* язык: украинский для uk, английский для языков вне СНГ, иначе русский — так же, как в приложении */
const RU_LIKE = ['ru', 'be', 'kk', 'uz', 'ky', 'tg', 'az', 'hy', 'ka', 'tk'];
function langOf(code) {
  const c = String(code || 'ru').toLowerCase().slice(0, 2);
  return c === 'uk' ? 'uk' : RU_LIKE.includes(c) ? 'ru' : 'en';
}
const BTN = {
  ru: { farm: '🐂 Зайти на ферму', chan: '📢 Канал GrindPash', open: '🐂 Открыть тренировку' },
  uk: { farm: '🐂 Зайти на ферму', chan: '📢 Канал GrindPash', open: '🐂 Відкрити тренування' },
  en: { farm: '🐂 Enter the farm', chan: '📢 GrindPash channel', open: '🐂 Open workout' },
};
function keyboard(l) {
  const b = BTN[l] || BTN.ru;
  return { inline_keyboard: [[{ text: b.farm, web_app: { url: APP_URL } }], [{ text: b.chan, url: CHANNEL_URL }]] };
}
const KEYBOARD = keyboard('ru');

function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const WELCOME = {
  ru: ['🐂 <b>Добро пожаловать на ферму%n!</b>', 'GrindPash — ферма, где из телят растят быков. По натурахе, без фармы и сказок.', 'Что внутри:',
    ['💪 Программы тренировок с подсказками весов и прогрессией', '🐂 Тренер, который не даст халтурить и пропускать тренировки', '🍽 КБЖУ, дневник питания со сканером штрихкодов и готовые рационы', '📸 Техника каждого упражнения в картинках', '📊 Отчёт после тренировки: какие мышцы отработал, а какие отстают'],
    'Жми «Зайти на ферму» — и погнали 👇'],
  uk: ['🐂 <b>Ласкаво просимо на ферму%n!</b>', 'GrindPash — ферма, де з телят ростять биків. Натурально, без фарми й казок.', 'Що всередині:',
    ['💪 Програми тренувань із підказками ваг і прогресією', '🐂 Тренер, який не дасть халтурити й пропускати тренування', '🍽 КБЖВ, щоденник харчування зі сканером штрихкодів і готові раціони', '📸 Техніка кожної вправи в картинках', '📊 Звіт після тренування: які м\'язи пропрацював, а які відстають'],
    'Тисни «Зайти на ферму» — і погнали 👇'],
  en: ['🐂 <b>Welcome to the farm%n!</b>', 'GrindPash is a farm where calves grow into bulls. Natural, no gear, no fairy tales.', "What's inside:",
    ['💪 Training programs with weight tips and progression', "🐂 A coach who won't let you slack off or skip workouts", '🍽 Macros, a food diary with a barcode scanner and ready-made meal plans', '📸 Technique pictures for every exercise', '📊 Post-workout report: which muscles you trained and which are lagging'],
    'Tap "Enter the farm" and let\'s go 👇'],
};
function welcome(name, l) {
  const w = WELCOME[l] || WELCOME.ru;
  return w[0].replace('%n', name ? ', ' + esc(name) : '') + '\n\n' + w[1] + '\n\n' + w[2] + '\n' + w[3].join('\n') + '\n\n' + w[4];
}
/* на свободный текст тренер отвечает по-русски; остальным — короткая фраза на их языке */
const OTHER = {
  uk: ['Я тут, бро 🐂 Усе головне — у застосунку: програми, ваги, харчування.', 'Тренер на зв\'язку. Відкривай ферму й тренуйся 💪'],
  en: ["I'm here, bro 🐂 Everything that matters is in the app: programs, weights, nutrition.", 'Coach here. Open the farm and get training 💪'],
};

/*
 * Тренер отвечает заготовками. Правила проверяются сверху вниз, первое совпадение выигрывает,
 * поэтому важные темы (фарма, болезнь, боль) стоят выше приветствий и болтовни.
 * W(...) — слово начинается с одного из корней; X(...) — сообщение целиком из одного слова.
 * Текст приводится к нижнему регистру, «ё» → «е».
 */
const W = (...s) => new RegExp('(?:^|[^а-яa-z0-9])(?:' + s.join('|') + ')', 'i');
const X = (...s) => new RegExp('^(?:' + s.join('|') + ')[\\s!.,)?+]*$', 'i');

const RULES = [
  // реклама и ссылки
  { re: W('https?:', 'www\\.', 't\\.me/'), a: [
    'Ссылки и рекламу не принимаю. Только подходы и повторения 🐂',
    'Рекламу неси в другое место. Тут ферма.',
  ] },
  // фарма — до тестостерона и курсов
  { re: W('стероид', 'фарм', 'анабол', 'гормон роста', 'sarm', 'сарм', 'тренболон', 'оксандролон', 'туринабол', 'нандрол', 'колоть', 'колюсь', 'уколы', 'курс тест', 'тестостерон.{0,20}(колоть|уколоть|купить|курс)'), a: [
    'Ферма на натурахе. Фарму не обсуждаем. Сначала сон, жратва и зал 🐂',
    'Хочешь фарму — это не ко мне. Я из телят быков делаю по натурахе.',
    'Без фармы ты ещё даже не начинал. Выжми из натурахи всё — потом поговорим. Спойлер: не поговорим.',
  ] },
  // болезнь — до боли
  { re: W('заболел', 'болею', 'простыл', 'простуд', 'температур', 'грипп', 'ковид', 'covid', 'насморк', 'горло'), a: [
    'С температурой в зал не идём. Отлежись, потом вернёшься и наверстаем.',
    'Болеешь — отдыхай. Лёгкий насморк без температуры — можно размяться. С температурой — только диван, чай и сон.',
  ] },
  // боль и травмы
  { re: W('болит', 'болят', 'боль(?!ш)', 'травм', 'потянул', 'хрустит', 'хруст', 'защемил', 'растянул', 'вывих', 'грыж'), a: [
    'Если реально болит — не геройствуй, сходи к врачу. Если просто ноет после ног — это рост.',
    'Боль в суставе — стоп и к врачу. Крепатура в мышцах — нормально, работаем дальше.',
    'Острая боль — это не «надо дожать», это «надо к врачу». Здоровье важнее одного подхода.',
  ] },
  // наезды на тренера
  { re: W('тупой', 'тупая', 'дурак', 'идиот', 'заткнись', 'отстань', 'бесишь', 'долбо', 'лох', 'урод', 'говно', 'пош[её]л нах', 'иди нах', 'нахуй тебя', 'хуйня', 'пидор', 'сука'), a: [
    'Злость — это хорошо. Неси её в зал, там пригодится 🐂',
    'Обзываться все могут. А присесть сотку — нет.',
    'Записал в твой дневник: «злой, но без тренировки». Исправляй.',
    'Ругаться будешь на штангу. Иди.',
  ] },
  // кто ты
  { re: W('ты кто', 'кто ты', 'ты бот', 'ты живой', 'ты человек', 'ты ии', 'ты робот', 'нейросет', 'как тебя зовут', 'тво[её] имя', 'как звать'), a: [
    'Я Тренер. Имя тебе знать не обязательно. Моя задача — чтобы ты пахал.',
    'Я бык-тренер фермы GrindPash. Не живой, но спуску не дам.',
  ] },
  // приложение не работает
  { re: W('не работает', 'не открыва', 'не грузит', 'не загружа', 'баг', 'ошибк', 'глючит', 'глюк', 'вылета', 'завис', 'сломал', 'не сохраня', 'пропали'), kb: 'both', a: [
    'Если ферма барахлит — обнови Telegram и открой приложение заново. Не помогло — напиши в чат канала, разберёмся.',
  ] },
  // цена и подписка
  { re: W('сколько стоит', 'цена', 'стоимост', 'платн', 'бесплатн', 'подписк', 'оплат', 'заплатить', 'деньги', 'прайс'), a: [
    'Сейчас ферма бесплатная. Пользуйся, пока дают 🐂',
    'Пока бесплатно. Так что отговорок нет — иди тренируйся.',
  ] },
  // живой тренер, ведение
  { re: W('персонал', 'индивидуал', 'ведени', 'консультац', 'тренер живой', 'живой тренер', 'сергей', 'серег', 'серж', 'автор', 'админ', 'связаться', 'в личку', 'в лс', 'с человеком', 'составь программ', 'составить программ'), kb: 'both', a: [
    'Личное ведение и вопросы автору — в чат канала GrindPash, там Серёга. А я тут за дисциплину.',
    'Живой тренер — это Серёга, пиши в канал. Я — бык, моё дело гонять тебя в зал.',
  ] },
  // что умеешь
  { re: W('что умеешь', 'что ты умеешь', 'что можешь', 'помощь', 'помоги', 'help', 'как пользоваться', 'как это работает', 'что тут', 'что здесь', 'инструкц', 'зачем ты'), a: [
    'Жми «Зайти на ферму»: там анкета, программа, КБЖУ, техника упражнений и я — слежу, чтобы ты не халтурил.',
    'Всё просто: заходишь на ферму, выбираешь программу, записываешь подходы и еду. Остальное подскажу.',
  ] },
  // новичок
  { re: W('новичок', 'новенький', 'начинающ', 'с чего начать', 'первый раз', 'никогда не занима', 'только начал', 'начать занимат', 'начать качат', 'хочу начать'), a: [
    'Новичок — это прекрасно: у тебя самый быстрый рост впереди. Заходи на ферму, бери «Фулбади» и делай по плану.',
    'Начни с 3 тренировок в неделю на всё тело — программа «Фулбади» внутри, техника каждого упражнения в картинках.',
  ] },
  // возраст
  { re: W('мне [3-7]\\d', 'в моем возрасте', 'поздно начинать', 'уже поздно', 'старый', 'возраст'), a: [
    'Поздно — это никогда. Мышцы растут в любом возрасте, просто начни.',
    'Лучшее время начать было 10 лет назад. Второе лучшее — сегодня.',
  ] },
  // девушки
  { re: W('девуш', 'девчон', 'я девочка', 'женщин', 'для жены', 'для девоч'), a: [
    'Ферма для всех. Девушкам те же принципы: база, прогрессия и упор на ягодицы.',
    'Тёлочки на ферме тоже есть 🐮 Программы работают одинаково — главное прогрессия.',
  ] },
  // натуральный тестостерон (после фармы)
  { re: W('тестостерон', 'низкий тест', 'поднять тест', 'тест низк', 'либидо'), a: [
    'Тест поднимается сном 7–9 часов, тяжёлым залом, сбросом лишнего жира и нормальными жирами в еде.',
    'Подозреваешь низкий тест — сдай анализы и иди к эндокринологу. А сон и зал никто не отменял.',
  ] },
  // креатин
  { re: W('креатин'), a: [
    'Креатин — 3–5 г в день, каждый день, без перерывов. А теперь в зал.',
    'Креатин — самая изученная добавка. Воду держит в мышцах, а не под кожей.',
    'Загрузка не нужна: 3–5 г в день, и через месяц мышцы насыщены.',
  ] },
  // белок
  { re: W('бел(ок|ка|ку|ке|ком)', 'протеин', 'протеин'), a: [
    'Белок — 1,6–2 г на кило веса в день. Норму посчитает ферма 👇',
    'Протеин — это просто еда в порошке. Не добираешь белок едой — пей.',
  ] },
  // БАДы
  { re: W('бад', 'витамин', 'магни', 'омег', 'цинк', 'д3', 'd3', 'добавк', 'ашваганд', 'габа'), a: [
    'База: магний, D3 зимой, омега-3, цинк. Пост про БАДы есть в канале.',
    'Добавки — вишенка. Торт — это сон, еда и зал.',
  ] },
  // кофеин
  { re: W('кофе', 'предтрен', 'энергетик', 'кофеин', 'редбул', 'монстр'), a: [
    'Кофе перед тренировкой — норм. Энергетики литрами — нет. И не позже чем за 6 часов до сна.',
  ] },
  // вода
  { re: W('сколько пить', 'пить воду', 'вод[аыу]'), a: [
    'Пей около 30–35 мл воды на кило веса в день. Потеешь в зале — больше.',
  ] },
  // сон
  { re: W('сон', 'сна(?![а-я])', 'спать', 'сплю', 'высып', 'бессонниц', 'не спится', 'недосып'), a: [
    'Сон — главный анаболик, и он бесплатный. 7–9 часов, без телефона перед сном.',
    'Не высыпаешься — не растёшь. Ложись раньше, телефон — подальше.',
  ] },
  // плато
  { re: W('плато', 'нет прогресс', 'не раст[её]т', 'не расту', 'стою на месте', 'вес стоит', 'не прибавля', 'застрял', 'не получается'), a: [
    'Нет прогресса — проверь три вещи: сон, еду и записываешь ли ты веса. Без записей прогресса не бывает.',
    'Плато ломается так: добавь калорий, высыпайся и прибавляй хотя бы по повтору. Ферма покажет, где ты топчешься.',
  ] },
  // набор массы
  { re: W('масс(?!аж)', 'набрать', 'набор', 'набира', 'худой', 'дрищ', 'тощий', 'не поправля'), a: [
    'Профицит, белок и тяжёлые подходы с прогрессией. Программа внутри 👇',
    'Не растёшь — значит мало ешь или мало пашешь. Проверь КБЖУ в приложении.',
    'Худой — значит мало ешь. Профицит 300–500 ккал и белок. Считай в приложении.',
  ] },
  // похудение
  { re: W('похуд', 'сушк', 'сушу', 'сушит', 'жир', 'скинуть', 'сбросить', 'живот', 'бока', 'толст', 'лишний вес', 'вес уходит', 'дефицит'), a: [
    'Дефицит калорий, белок и зал. Калории посчитает ферма 👇',
    'Жир уходит на кухне, а форма делается в зале. Записывай еду в приложении.',
    'Пресс есть у всех, его просто прячет жир. Дефицит калорий — и он покажется.',
  ] },
  // пресс
  { re: W('пресс', 'кубик'), a: [
    'Пресс качают на кухне. Подъёмы ног в программе есть, а остальное — дефицит калорий.',
    'Кубики видно при низком проценте жира. Качай пресс 2–3 раза в неделю и следи за КБЖУ.',
  ] },
  // сладкое и срывы
  { re: W('сладк', 'шоколад', 'торт', 'фастфуд', 'бургер', 'пицц', 'чипс', 'читмил', 'сорвал', 'обожрал', 'переел', 'нажрал'), a: [
    'Один читмил форму не испортит. Испортит, если читмил каждый день. Запиши и иди дальше.',
    'Сорвался — не страшно. Страшно бросить. Завтра всё по плану.',
  ] },
  // алкоголь
  { re: W('пив', 'бух', 'алкогол', 'водк', 'вин(о|а|ишк)', 'пьян', 'похмел', 'выпил', 'коньяк', 'виски'), a: [
    'Алкоголь бьёт по тесту, сну и восстановлению. Хочешь быть быком — меньше бухла.',
    'С похмелья тяжёлые веса не бери. Вода, еда, лёгкая тренировка — и больше так не делай.',
  ] },
  // курение
  { re: W('курю', 'курит', 'курен', 'сигарет', 'вейп', 'кальян', 'айкос', 'iqos'), a: [
    'Лёгкие тебе ещё понадобятся — на приседе их не хватает. Бросай.',
  ] },
  // питание
  { re: W('что есть', 'что поесть', 'что жрать', 'питани', 'рацион', 'диет', 'калори', 'кбжу', 'сколько есть', 'меню', 'завтрак', 'обед', 'ужин', 'перекус', 'еда', 'жрат'), a: [
    'КБЖУ посчитает ферма: заполни анкету и записывай еду. Сканер штрихкодов тоже есть.',
    'Основа: белок в каждый приём пищи, крупы, овощи, нормальные жиры. И записывай — иначе это не питание, а угадайка.',
  ] },
  // программа и частота
  { re: W('программ', 'сплит', 'фулбади', 'фулбоди', 'full ?body', 'верх.{0,3}низ', 'сколько раз в неделю', 'сколько тренировок', 'как часто', 'расписани'), a: [
    'Программы внутри фермы: «Верх / Низ» и «Фулбади». Выбирай и делай по плану 👇',
    'Оптимально 3–4 тренировки в неделю, каждую мышцу — дважды. Всё уже расписано в приложении.',
  ] },
  // подходы, веса, отказ
  { re: W('сколько подход', 'сколько повтор', 'какой вес', 'сколько жать', 'рабочий вес', 'до отказа', 'отказ', 'прогресси'), a: [
    'Подходы и повторы расписаны в программе, а вес я подскажу по прошлой тренировке. Записывай — и будет прогресс.',
    'Работай в 1–2 повторах от отказа. Сделал верх диапазона во всех подходах — добавляй вес.',
  ] },
  // разминка, растяжка
  { re: W('разминк', 'размят', 'размин', 'растяжк', 'заминк'), a: [
    'Разминка: 5 минут лёгкого кардио и 1–2 лёгких подхода перед первым упражнением на мышцу.',
  ] },
  // отдых между подходами
  { re: W('между подход', 'сколько отдыхать', 'таймер', 'отдых между'), a: [
    'Между тяжёлыми подходами 2–4 минуты, на мелкие мышцы — 2. Таймер есть в приложении.',
  ] },
  // дни отдыха, крепатура
  { re: W('отдых', 'отдыха', 'выходной', 'крепатур', 'забились'), a: [
    'Отдых — часть тренировки. Но выходной — это день, а не неделя.',
    'Крепатура — нормально, пройдёт за пару дней. Лёгкая тренировка её даже ускорит.',
  ] },
  // кардио
  { re: W('кардио', 'бег(ать|аю|ом|ов)', 'пробежк', 'беговая', 'дорожк', 'велосипед', 'велик', 'шаг(и|ов)', 'ходьб', 'степпер', 'эллипс'), a: [
    'Кардио — полезно для сердца и для дефицита. 8–10 тысяч шагов в день — уже отлично.',
    'Кардио после силовой, а не вместо неё. Мышцы делаются железом.',
  ] },
  // дома
  { re: W('дома', 'домашн', 'без зала', 'нет зала', 'нет денег на зал', 'турник', 'на улице', 'воркаут'), a: [
    'Дома тоже можно: отжимания, приседания, подтягивания. Но для серьёзного роста нужен зал с весами.',
    'Нет зала — делай что есть. Есть зал — не придумывай отговорки.',
  ] },
  // мышцы
  { re: W('ног', 'присед', 'квадрицепс', 'ягодиц', 'попа', 'попу', 'икры', 'икр'), a: [
    'Кто пропускает ноги — тот телёнок навсегда. Ноги — святое 🐂',
    'Присед — король упражнений. Ноги делаем минимум раз в неделю, лучше два.',
  ] },
  { re: W('бицепс', 'бицух', 'трицепс', 'руки', 'рук ', 'банки'), a: [
    'Рука — это на 2/3 трицепс. Хочешь большие руки — не забывай про него.',
    'Бицепс любят все, а растут руки от базы и трицепса. Всё есть в программе.',
  ] },
  { re: W('груд', 'жим леж'), a: [
    'Грудь растёт от жимов и прогрессии. Записывай веса — и каждую неделю чуть больше.',
  ] },
  { re: W('спин', 'подтяг', 'тяга', 'тягу', 'широчайш', 'крылья'), a: [
    'Спина — это подтягивания и тяги. Тяни локтями, а не руками.',
  ] },
  { re: W('плеч', 'дельт'), a: [
    'Широкие плечи делает средняя дельта. Махи в стороны — не ленись.',
  ] },
  { re: W('техник'), a: [
    'Техника каждого упражнения — в картинках внутри фермы. Открой упражнение и смотри 👇',
  ] },
  // пропуски
  { re: W('пропустил', 'прогулял', 'не пош[её]л', 'не ходил', 'давно не', 'забил', 'забросил', 'не был в зале'), a: [
    'Пропустил — значит, следующую делаешь без вариантов. Ферма всё видит 🐂',
    'Забросил? Возвращайся. Начни с лёгкой тренировки — через неделю будешь в ритме.',
  ] },
  // отчитался о тренировке
  { re: W('потренировал', 'сходил в зал', 'был в зале', 'отпахал', 'оттренил', 'сделал тренировк', 'закрыл тренировк', 'с зала', 'из зала', 'после зала', 'после тренировк'), a: [
    'Красава! Записал тренировку в приложении? Если нет — запиши, а то не считается.',
    'Вот это по-бычьи 🐂 Теперь поесть и выспаться.',
  ] },
  // рекорд
  { re: W('рекорд', 'пожал', 'новый вес', 'побил'), a: [
    'Мощно! Вот ради этого всё и делаем. Запиши в приложение 🔥',
    'Рекорд — это хорошо. Следующий — через прогрессию, а не через героизм.',
  ] },
  // лень и мотивация
  { re: W('лень', 'лениво', 'ленюсь', 'не хочу', 'устал', 'нет сил', 'мотивац', 'не могу заставить', 'потом', 'завтра', 'с понедельника', 'в понедельник'), a: [
    'Лень — не диагноз. Встал, оделся, пошёл 🐂',
    '«Завтра» — любимое слово телят. Быки идут сегодня.',
    'Мотивация приходит после первого подхода. Иди делай.',
    '«С понедельника» — самый популярный обман на ферме. Начинай сегодня.',
  ] },
  // шутки
  { re: W('анекдот', 'шутк', 'пошути', 'рассмеши', 'скучно'), a: [
    'Тренер: «Сколько раз подтягиваешься?» Телёнок: «Ни разу». Тренер: «Отлично, есть куда расти».',
    'Новичок спрашивает: «Когда будет результат?» Бык: «Через одну тренировку. Которую ты пропустил».',
    'Самое тяжёлое упражнение в зале — дойти до зала.',
  ] },
  // любовь и комплименты
  { re: W('люблю', 'любовь', 'женись', 'свидани', 'обнима'), a: [
    'Моя любовь — железо. Тебе советую то же.',
  ] },
  { re: W('крут', 'класс', 'топ', 'лучший', 'огонь', 'кайф', 'красав', 'молодец', 'харош', 'хорош бот'), a: [
    'Знаю. А теперь и ты стань крутым — в зал.',
    'Комплименты принимаю подходами.',
  ] },
  // благодарность
  { re: W('спасибо', 'спс', 'благодар', 'респект', 'сяп', 'thanks', 'thx'), a: [
    'Спасибо скажешь, когда шорты станут малы в бёдрах.',
    'Не благодари. Просто не пропускай тренировки.',
  ] },
  // как дела
  { re: W('как дела', 'как ты', 'как жизнь', 'как сам', 'что делаешь', 'ч[её] делаешь', 'как настроени'), a: [
    'У меня всё по плану. А у тебя тренировка по плану? Проверь 👇',
    'Стою, жду, когда ты придёшь в зал.',
  ] },
  // прощание (до приветствия: «доброй ночи»)
  { re: W('спокойной', 'доброй ночи', 'споки', 'сладких снов'), a: [
    'Спокойной ночи. Сон — тоже тренировка.',
    'Спи. 7–9 часов — и завтра на ферму 🐂',
  ] },
  { re: W('пока(?![а-я])', 'до свидани', 'до завтра', 'увидимся', 'бывай', 'бб(?![а-я])', 'bye'), a: [
    'Пока. Завтра жду на тренировке 🐂',
    'Бывай. И не пропускай.',
  ] },
  // приветствие
  { re: W('привет', 'прив(?![а-я])', 'здаров', 'здорово', 'здравств', 'хай(?![а-я])', 'хелло', 'hello', 'hi(?![a-z])', 'салам', 'добр(ый|ое|ой|ого) (день|утр|вечер)'), a: [
    'Здорово, бычара. Поздоровались — и в зал 🐂',
    'Привет. Тренировку уже сделал? Если нет — чего пишешь?',
    'Здорово. Ферма открыта, железо ждёт 👇',
  ] },
  { re: X('ку', 'йо', 'хей', 'qq', 'q', 'ky'), a: [
    'Здорово, бычара. Поздоровались — и в зал 🐂',
  ] },
  // идёт в зал
  { re: W('иду в зал', 'еду в зал', 'бегу в зал', 'пош[её]л в зал', 'погнали', 'го в зал', 'в зал'), a: [
    'Вот это правильно. Удачной тренировки 🐂',
    'Вот это по-бычьи. Не забудь записать подходы.',
  ] },
  { re: X('иду', 'пош[её]л', 'погнали', 'го', 'гоу', 'бегу'), a: [
    'Вот это правильно. Удачной тренировки 🐂',
  ] },
  // смех
  { re: W('ахах', 'хаха', 'хехе', 'хах', 'лол', 'ору', 'ржу', 'ржака', 'xd', '😂', '🤣', '\\){2,}'), a: [
    'Смешно тебе. Ноги сами себя не прокачают.',
    'Посмеялись — и в зал.',
  ] },
  // согласие / отказ одним словом
  { re: X('ок', 'окей', 'ok', 'okay', 'ага', 'угу', 'понял', 'поняла', 'принял', 'хорошо', 'ладно', 'договорились', 'да', 'ясно', 'понятно', 'норм', 'хорош', '\\+', '👍'), a: [
    'Не «ок», а иди делай.',
    'Вот и договорились. Жду отчёт в приложении 🐂',
  ] },
  { re: X('нет', 'неа', 'не', 'no'), a: [
    '«Нет» — это не ответ. Ответ — подход.',
  ] },
];

const QUESTION = [
  'Хватит вопросов, пиздуй в зал 🐂',
  'Отвечу, когда сделаешь подход. А лучше три.',
  'Хороший вопрос. Ответ: иди тренируйся.',
  'Все ответы — внутри фермы 👇',
  'Вопросы по ведению — Серёге в канал. А мой ответ всегда один: в зал.',
];
const ANY = [
  'Хватит болтать, пиздуй в зал 🐂',
  'Я не для переписки. Я для того, чтобы ты пахал.',
  'Пока ты пишешь, кто-то жмёт. Давай в зал.',
  'Бык не разговаривает. Бык тренируется.',
  'Сообщение получил. Тренировку — нет. Исправляй 👇',
  'Ты сюда поболтать пришёл или расти?',
  'Меньше слов — больше повторений.',
  'Это не чат поддержки, это ферма. Работать!',
  'Записал. А теперь закрой телегу и иди тягай.',
  'Тренер занят: смотрит, как ты пропускаешь день ног.',
  'Есть силы печатать — есть силы на подход.',
  'Интересно. Но штанга сама себя не поднимет.',
  'Каждое сообщение мне — это минус один подход тебе.',
  'Я тебя услышал. Железо — пока нет.',
  'Слова не качают. Качают подходы.',
  'Телята болтают, быки тренируются. Ты кто?',
  'Понял. Принял. Иди в зал.',
];
const NOTEXT = [
  'Стикерами мышцы не накачаешь 🐂',
  'Голосовые не слушаю. Слушаю только звон блинов.',
  'Красиво. А теперь в зал.',
  'Фото формы покажешь через месяц тренировок. Иди пахать.',
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function norm(t) { return String(t || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
function answer(text) {
  const t = norm(text);
  if (!t) return { text: pick(NOTEXT) };
  for (const r of RULES) if (r.re.test(t)) return { text: pick(r.a), kb: r.kb };
  return { text: pick(t.includes('?') ? QUESTION : ANY) };
}
const APP_ONLY = { inline_keyboard: [[{ text: '🐂 Зайти на ферму', web_app: { url: APP_URL } }]] };

async function secretOf(token) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gp-webhook:' + token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 48);
}

async function tg(env, method, body) {
  const r = await fetch('https://api.telegram.org/bot' + env.BOT_TOKEN + '/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}


/* ---------- общая база штрихкодов (Cloudflare KV, привязка BC) ---------- */
const ORIGIN = 'https://spash4.github.io';
const CORS = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'vary': 'origin' };
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8' }, CORS, extra) });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/* Проверка подписи Telegram initData: доказывает, что запрос пришёл из нашего Mini App от реального пользователя. */
async function checkInit(init, token) {
  if (typeof init !== 'string' || init.length > 4096) return null;
  const p = new URLSearchParams(init);
  const hash = p.get('hash');
  if (!hash) return null;
  p.delete('hash');
  const dcs = [...p.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([k, v]) => k + '=' + v).join('\n');
  const enc = new TextEncoder();
  const k1 = await crypto.subtle.importKey('raw', enc.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', k1, enc.encode(token));
  const k2 = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  if (hex(await crypto.subtle.sign('HMAC', k2, enc.encode(dcs))) !== hash) return null;
  const age = Date.now() / 1000 - Number(p.get('auth_date'));
  if (!(age >= -300 && age < 86400)) return null;
  try { const u = JSON.parse(p.get('user') || 'null'); return u && u.id ? u : null; } catch (e) { return null; }
}

function cleanFood(b) {
  const code = String(b.code || '');
  if (!/^\d{8,14}$/.test(code)) return null;
  const n = String(b.n || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!n) return null;
  const v = ['k', 'p', 'f', 'c'].map((x) => Math.round(Number(b[x]) * 10) / 10);
  if (v.some((x) => !Number.isFinite(x) || x < 0)) return null;
  const [k, p, f, c] = v;
  if (k > 950 || p > 100 || f > 100 || c > 100 || p + f + c > 105) return null;
  return { code, n, k, p, f, c };
}

async function barcodeApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!env.BC) return json({ error: 'storage' }, 503);
  if (request.method === 'GET') {
    const code = url.pathname.slice(4);
    if (!/^\d{8,14}$/.test(code)) return json({ error: 'code' }, 400);
    const v = await env.BC.get('bc:' + code, 'json');
    if (!v) return json({ found: false }, 404, { 'cache-control': 'public, max-age=60' });
    return json({ found: true, n: v.n, k: v.k, p: v.p, f: v.f, c: v.c }, 200, { 'cache-control': 'public, max-age=300' });
  }
  if (request.method === 'POST' && url.pathname === '/bc') {
    const raw = await request.text();
    if (raw.length > 6000) return json({ error: 'size' }, 413);
    let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json' }, 400); }
    const user = await checkInit(b.init, env.BOT_TOKEN);
    if (!user) return json({ error: 'auth' }, 401);
    const food = cleanFood(b);
    if (!food) return json({ error: 'data' }, 400);
    const day = new Date().toISOString().slice(0, 10), rk = 'rl:' + user.id + ':' + day;
    const used = Number(await env.BC.get(rk)) || 0;
    if (used >= 30) return json({ error: 'limit' }, 429);
    const key = 'bc:' + food.code, old = await env.BC.get(key, 'json');
    if (old && old.uid !== user.id) return json({ ok: true, kept: true });
    await env.BC.put(key, JSON.stringify({ n: food.n, k: food.k, p: food.p, f: food.f, c: food.c, uid: user.id, ts: Date.now() }));
    await env.BC.put(rk, String(used + 1), { expirationTtl: 172800 });
    return json({ ok: true });
  }
  return json({ error: 'method' }, 405);
}


/* ---------- статистика (Cloudflare D1, привязка DB) ----------
 * /ping — приложение сообщает «зашёл сегодня» (раз в день) и «закончил тренировку». Нужна подпись initData.
 *   Храним: хеш Telegram ID (сам ID не храним), страну по IP (Cloudflare), язык, платформу, даты и счётчики.
 * /admin — сводка для владельца. Доступ только если Telegram ID есть в переменной ADMIN_IDS (через запятую).
 */
const STATS_SQL = [
  'CREATE TABLE IF NOT EXISTS users (uid TEXT PRIMARY KEY, first_day TEXT, last_day TEXT, country TEXT, lang TEXT, platform TEXT, open_days INTEGER DEFAULT 1, workouts INTEGER DEFAULT 0, last_workout_day TEXT)',
  'CREATE TABLE IF NOT EXISTS act (day TEXT, uid TEXT, opens INTEGER DEFAULT 0, workouts INTEGER DEFAULT 0, PRIMARY KEY (day, uid))',
  'CREATE INDEX IF NOT EXISTS act_day ON act(day)',
  /* доступ: seen — когда сервер впервые увидел человека (серверное время, подделать нельзя) */
  'CREATE TABLE IF NOT EXISTS acc (uid TEXT PRIMARY KEY, seen INTEGER)',
  /* оплаты Tribute: until — до какого момента открыт PRO (мс) */
  'CREATE TABLE IF NOT EXISTS subs (uid TEXT PRIMARY KEY, until INTEGER, kind TEXT, upd INTEGER)',
  'CREATE TABLE IF NOT EXISTS pay_log (ts INTEGER, name TEXT, uid TEXT, period TEXT, amount INTEGER, currency TEXT)',
  /* свои упражнения людей — предложения в общую базу. k — нормализованное название; n — сколько разных людей добавили; st=1 — админ скрыл */
  'CREATE TABLE IF NOT EXISTS ex_sug (k TEXT PRIMARY KEY, name TEXT, p TEXT, eq TEXT, n INTEGER DEFAULT 0, first INTEGER, last INTEGER, st INTEGER DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS ex_sug_u (k TEXT, uid TEXT, PRIMARY KEY (k, uid))',
];
let statsReady = false;
/* ворота фермы: кто появился до этого момента — 🐂 основатель (всё навсегда). После — 7 дней пробного периода, потом PRO. */
const GATE_AT = Date.UTC(2026, 11, 23, 22, 0, 0); /* 24.12.2026 00:00 по Киеву */
const TRIAL_MS = 7 * 864e5;
const LIFETIME = 4102444800000; /* 2100 год — «навсегда» */
async function statsInit(env) {
  if (statsReady) return;
  await env.DB.batch(STATS_SQL.map((q) => env.DB.prepare(q)));
  /* до закрытия ворот все, кто уже есть в статистике, — основатели */
  if (Date.now() < GATE_AT) await env.DB.prepare('INSERT OR IGNORE INTO acc (uid, seen) SELECT uid, 0 FROM users').run();
  statsReady = true;
}
function kyivDay(ms) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}
async function uidOf(id, token) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode('gp-stats:' + token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(String(id)))).slice(0, 24);
}
function isAdmin(env, id) {
  return String(env.ADMIN_IDS || '').split(',').map((x) => x.trim()).filter(Boolean).includes(String(id));
}
async function pingApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = await request.text();
  if (raw.length > 6000) return json({ error: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json' }, 400); }
  const user = await checkInit(b.init, env.BOT_TOKEN);
  if (!user) return json({ error: 'auth' }, 401);
  const admin = isAdmin(env, user.id);
  if (!env.DB) return json({ ok: false, admin });
  await statsInit(env);
  const uid = await uidOf(user.id, env.BOT_TOKEN), day = kyivDay(Date.now());
  const country = String((request.cf && request.cf.country) || 'XX').slice(0, 2).toUpperCase();
  const lang = ['ru', 'uk', 'en'].includes(b.l) ? b.l : 'ru';
  const platform = String(b.p || '').replace(/[^a-z_]/gi, '').slice(0, 16) || 'unknown';
  const fd = /^\d{4}-\d{2}-\d{2}$/.test(String(b.fd || '')) && b.fd <= day && b.fd >= '2026-01-01' ? b.fd : day;
  const total = Math.max(0, Math.min(5000, Math.floor(Number(b.w) || 0)));
  const workout = b.ev === 'workout' ? 1 : 0;
  const cur = await env.DB.prepare('SELECT opens, workouts FROM act WHERE day = ? AND uid = ?').bind(day, uid).first();
  if (cur && cur.opens + cur.workouts > 100) return json({ ok: true, admin });
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO users (uid, first_day, last_day, country, lang, platform, open_days, workouts, last_workout_day) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8) ' +
      'ON CONFLICT(uid) DO UPDATE SET open_days = users.open_days + (users.last_day <> excluded.last_day), last_day = excluded.last_day, ' +
      'first_day = MIN(users.first_day, excluded.first_day), country = excluded.country, lang = excluded.lang, platform = excluded.platform, ' +
      'workouts = MAX(users.workouts + ?9, excluded.workouts), last_workout_day = COALESCE(excluded.last_workout_day, users.last_workout_day)'
    ).bind(uid, fd, day, country, lang, platform, total, workout ? day : null, workout),
    env.DB.prepare('INSERT INTO act (day, uid, opens, workouts) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(day, uid) DO UPDATE SET opens = act.opens + ?3, workouts = act.workouts + ?4')
      .bind(day, uid, workout ? 0 : 1, workout),
    env.DB.prepare('INSERT OR IGNORE INTO acc (uid, seen) VALUES (?1, ?2)').bind(uid, Date.now()),
  ]);
  if (b.hist && typeof b.hist === 'object') await statsHist(env, uid, day, b.hist);
  return json({ ok: true, admin });
}
/* разовая подгрузка истории с телефона: дни тренировок и дни с записями еды (до подключения статистики сервер их не видел) */
async function statsHist(env, uid, today, h) {
  const okd = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x)) && x >= '2026-01-01' && x < today;
  const w = {}, days = {};
  if (h.w && typeof h.w === 'object') for (const [d, n] of Object.entries(h.w).slice(0, 200)) if (okd(d)) { w[d] = Math.max(0, Math.min(10, Math.floor(Number(n) || 0))); days[d] = 1; }
  if (Array.isArray(h.f)) for (const d of h.f.slice(0, 200)) if (okd(d)) days[d] = 1;
  const list = Object.keys(days).sort().slice(-200);
  const since = okd(h.s) ? h.s : null;
  const first = [list[0], since].filter(Boolean).sort()[0];
  const lastW = Object.keys(w).filter((d) => w[d] > 0).sort().pop() || null;
  const st = list.map((d) => env.DB.prepare('INSERT OR IGNORE INTO act (day, uid, opens, workouts) VALUES (?1, ?2, 0, ?3)').bind(d, uid, w[d] || 0));
  st.push(env.DB.prepare('UPDATE users SET first_day = MIN(first_day, COALESCE(?2, first_day)), open_days = MAX(open_days, ?3), ' +
    'last_workout_day = CASE WHEN ?4 IS NOT NULL AND (last_workout_day IS NULL OR last_workout_day < ?4) THEN ?4 ELSE last_workout_day END WHERE uid = ?1')
    .bind(uid, first || null, list.length + 1, lastW));
  await env.DB.batch(st);
}
/* ---------- доступ к ферме ----------
 * /me — приложение спрашивает статус: founder (основатель) / pro (оплачено) / trial (пробная неделя) / expired / open (ворота ещё открыты).
 * /tribute — уведомления Tribute об оплатах. Подпись: заголовок trbt-signature = HMAC-SHA256(тело, TRIBUTE_KEY).
 */
async function accessOf(env, uid, admin) {
  const now = Date.now();
  await env.DB.prepare('INSERT OR IGNORE INTO acc (uid, seen) VALUES (?1, ?2)').bind(uid, now).run();
  const a = await env.DB.prepare('SELECT seen FROM acc WHERE uid = ?').bind(uid).first();
  const sub = await env.DB.prepare('SELECT until, kind FROM subs WHERE uid = ?').bind(uid).first();
  const seen = a ? a.seen : now;
  const founder = admin || seen < GATE_AT;
  const until = sub && sub.until > now ? sub.until : 0;
  const te = Math.max(seen, GATE_AT) + TRIAL_MS;
  let st;
  if (founder) st = 'founder';
  else if (until) st = 'pro';
  else if (now < GATE_AT) st = 'open';
  else if (now < te) st = 'trial';
  else st = 'expired';
  return { st, until: until || null, kind: until ? sub.kind : null, te: founder ? null : te, gate: GATE_AT, now };
}
/* номер основателя: по дню первого захода, при равенстве — по uid. После закрытия ворот не меняется */
async function founderNum(env, uid) {
  const me = await env.DB.prepare('SELECT u.first_day d FROM users u WHERE u.uid = ?1').bind(uid).first();
  if (!me || !me.d) return null;
  const r = await env.DB.prepare('SELECT COUNT(*) n FROM acc a JOIN users u ON u.uid = a.uid WHERE a.seen < ?1 AND (u.first_day < ?2 OR (u.first_day = ?2 AND a.uid <= ?3))').bind(GATE_AT, me.d, uid).first();
  return r ? r.n : null;
}
/* основатель ли (без записи в базу: человек из чата, который ни разу не открывал приложение, основателем не становится) */
async function isFounderUid(env, uid) {
  const a = await env.DB.prepare('SELECT seen FROM acc WHERE uid = ?1').bind(uid).first();
  return !!(a && a.seen < GATE_AT);
}
/* метка «Основатель фермы» в чате обсуждения канала. Бот — админ чата с правом «Управление метками».
 * Ставим один раз на человека и чат (KV tag:<uid>:<chat>), чужие метки и админов не трогаем. */
const FOUNDER_TAG = 'Основатель фермы';
/* антиспам в чате: «via @бот», кнопки-ссылки, сообщения чужих ботов, пересылки со ссылками. Админов не трогаем. Боту нужно право «Удаление сообщений». */
const OWN_BOT = 'grindpashbot', OWN_CHANNEL = 'grindpash';
function isSpam(m) {
  if (!m || m.is_automatic_forward || m.sender_chat) return false;
  const un = (u) => String((u && u.username) || '').toLowerCase();
  if (m.from && m.from.is_bot && un(m.from) !== OWN_BOT) return true;
  if (m.via_bot && un(m.via_bot) !== OWN_BOT) return true;
  if (m.reply_markup && m.reply_markup.inline_keyboard && m.reply_markup.inline_keyboard.length) return true;
  const fo = m.forward_origin;
  if (fo) {
    const src = fo.chat || fo.sender_chat || fo.sender_user;
    if (src && un(src) === OWN_CHANNEL) return false;
    if (fo.sender_user && fo.sender_user.is_bot && un(fo.sender_user) !== OWN_BOT) return true;
    const ents = (m.entities || []).concat(m.caption_entities || []);
    if (ents.some((e) => e.type === 'url' || e.type === 'text_link' || e.type === 'mention')) return true;
  }
  return false;
}
async function antiSpam(env, m) {
  if (!isSpam(m)) return false;
  const cm = await tg(env, 'getChatMember', { chat_id: m.chat.id, user_id: m.from.id });
  const st = cm.ok && cm.result && cm.result.status;
  if (st === 'administrator' || st === 'creator') return false;
  const r = await tg(env, 'deleteMessage', { chat_id: m.chat.id, message_id: m.message_id });
  return !!r.ok;
}
async function tagFounder(env, chatId, from) {
  if (!from || from.is_bot || !env.DB || !env.BC) return;
  const uid = await uidOf(from.id, env.BOT_TOKEN), key = 'tag:' + uid + ':' + chatId;
  if (await env.BC.get(key)) return;
  await statsInit(env);
  if (!(await isFounderUid(env, uid))) { if (Date.now() >= GATE_AT) await env.BC.put(key, '0', { expirationTtl: 30 * 86400 }); return; }
  const cm = await tg(env, 'getChatMember', { chat_id: chatId, user_id: from.id });
  const st = cm.ok && cm.result && cm.result.status;
  if (st !== 'member' && st !== 'restricted') { if (st === 'administrator' || st === 'creator') await env.BC.put(key, 'admin'); return; }
  if (cm.result.tag) { await env.BC.put(key, 'own'); return; }
  const r = await tg(env, 'setChatMemberTag', { chat_id: chatId, user_id: from.id, tag: FOUNDER_TAG });
  if (r.ok) await env.BC.put(key, '1');
}
async function meApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = await request.text();
  if (raw.length > 6000) return json({ error: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json' }, 400); }
  const user = await checkInit(b.init, env.BOT_TOKEN);
  if (!user) return json({ error: 'auth' }, 401);
  if (!env.DB) return json({ st: 'founder', gate: GATE_AT, now: Date.now() }); /* без базы никого не блокируем */
  await statsInit(env);
  const uid = await uidOf(user.id, env.BOT_TOKEN);
  /* особые люди: KV sp:<username> = {t, l:[...], s}. Хранится только в Cloudflare, в код (он публичный) не попадает.
     Такой человек всегда основатель — даже если впервые открыл ферму после закрытия ворот. */
  let sp = null;
  if (env.BC && user.username) { try { sp = JSON.parse((await env.BC.get('sp:' + String(user.username).toLowerCase())) || 'null'); } catch (e) { sp = null; } }
  if (sp) await env.DB.prepare('INSERT INTO acc (uid, seen) VALUES (?1, 0) ON CONFLICT(uid) DO UPDATE SET seen = 0').bind(uid).run();
  /* основатель вручную: KV fd:<username> = 'ГГГГ-ММ-ДД' (когда реально пришёл, например нажал /start, но в ферму не заходил до ворот) */
  let fd = null;
  if (!sp && env.BC && user.username) { try { fd = await env.BC.get('fd:' + String(user.username).toLowerCase()); } catch (e) { fd = null; } }
  if (fd) {
    await env.DB.prepare('INSERT INTO acc (uid, seen) VALUES (?1, 0) ON CONFLICT(uid) DO UPDATE SET seen = 0').bind(uid).run();
    if (/^\d{4}-\d{2}-\d{2}$/.test(fd)) await env.DB.prepare('UPDATE users SET first_day = MIN(first_day, ?2) WHERE uid = ?1').bind(uid, fd).run();
  }
  const acc = await accessOf(env, uid, isAdmin(env, user.id));
  if (acc.st === 'founder') acc.fn = await founderNum(env, uid);
  if (sp) { acc.st = 'founder'; acc.sp = sp; }
  if (isAdmin(env, user.id)) acc.adm = 1;
  const pr = await promoOf(env, uid, acc, isAdmin(env, user.id)); if (pr) acc.pr = pr;
  return json(acc);
}
/* акция-рулетка: настройки в KV promo:cur = {id, start, end (мс), links: {"30": ссылка Tribute с промокодом, "40": …, "50": …}}.
   Ссылки с промокодами только в KV (код публичный). Крутят только те, у кого нет PRO и кто не основатель; один прокрут на человека за акцию.
   Сектора на барабане идут по кругу как SPIN_SEG, выигрыш выбирается среди них поровну — вероятности как видно на барабане. */
const SPIN_SEG = ['30', '40', '30', '50', '30', '40', '30', 'again'];
async function promoCfg(env) {
  if (!env.BC) return null;
  try { const p = JSON.parse((await env.BC.get('promo:cur')) || 'null'); return p && p.id && p.links ? p : null; } catch (e) { return null; }
}
const promoOn = (p, now) => !!p && now >= (p.start || 0) && now <= p.end;
async function promoOf(env, uid, acc, admin) {
  const p = await promoCfg(env), now = Date.now();
  if (!promoOn(p, now) || (!admin && (acc.st === 'founder' || acc.st === 'pro'))) return null;
  let st = {}; try { st = JSON.parse((await env.BC.get('spin:' + p.id + ':' + uid)) || '{}'); } catch (e) { st = {}; }
  const r = { id: p.id, end: p.end };
  if (admin) r.test = 1;
  else if (st.d) { r.d = +st.d; r.link = p.links[st.d] || ''; }
  return r;
}
async function spinApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = await request.text();
  if (raw.length > 6000) return json({ error: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json' }, 400); }
  const user = await checkInit(b.init, env.BOT_TOKEN);
  if (!user) return json({ error: 'auth' }, 401);
  if (!env.DB || !env.BC) return json({ error: 'off' }, 503);
  const p = await promoCfg(env), now = Date.now();
  if (!promoOn(p, now)) return json({ error: 'off' }, 410);
  await statsInit(env);
  const uid = await uidOf(user.id, env.BOT_TOKEN), admin = isAdmin(env, user.id);
  const acc = await accessOf(env, uid, admin);
  if (!admin && (acc.st === 'founder' || acc.st === 'pro')) return json({ error: 'nope' }, 403);
  const key = 'spin:' + p.id + ':' + uid;
  let st = {}; if (!admin) { try { st = JSON.parse((await env.BC.get(key)) || '{}'); } catch (e) { st = {}; } }
  if (st.d) return json({ d: +st.d, seg: st.seg, link: p.links[st.d] || '', end: p.end, again: 0 });
  if (admin && b.again) st.a = 1;
  const rnd = new Uint32Array(1); crypto.getRandomValues(rnd);
  const pool = SPIN_SEG.map((v, i) => i).filter((i) => !(st.a && SPIN_SEG[i] === 'again'));
  const seg = pool[rnd[0] % pool.length], v = SPIN_SEG[seg];
  const ttl = Math.max(86400, Math.ceil((p.end - now) / 1000) + 14 * 86400);
  if (v === 'again') {
    if (!admin) await env.BC.put(key, JSON.stringify({ a: 1 }), { expirationTtl: ttl });
    return json({ again: 1, seg, end: p.end });
  }
  if (!admin) await env.BC.put(key, JSON.stringify({ a: st.a ? 1 : 0, d: v, seg, t: now }), { expirationTtl: ttl });
  return json({ d: +v, seg, link: p.links[v] || '', end: p.end, again: 0 });
}
/* сканер еды по фото: Workers AI (Llama 4 Scout). Лимиты, чтобы не выйти за бесплатные 10 000 нейронов в день:
   человеку SCAN_USER сканов в день, всем вместе SCAN_ALL. Фото нигде не сохраняется. */
const SCAN_USER = 5, SCAN_ADMIN = 50, SCAN_ALL = 180; /* ~38 нейронов на фото → 180 сканов ≈ 7 000 нейронов */
const SCAN_MODELS = ['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/meta/llama-4-scout-17b-16e-instruct']; /* вторая попытка, если ответ не разобрался */
const SCAN_LANG = { ru: 'Russian', uk: 'Ukrainian', en: 'English' };
function scanPrompt(l, hint) {
  return 'You are a nutritionist. Look at the food photo and estimate what is on it.\n' +
    'Reply with ONLY one JSON object, no other text:\n' +
    '{"dish":"short name of the whole meal","items":[{"name":"food name","g":grams,"kcal":kcal_per_100g,"p":protein_per_100g,"f":fat_per_100g,"c":carbs_per_100g}],"conf":"high|medium|low"}\n' +
    'Rules:\n' +
    '- Names in ' + (SCAN_LANG[l] || 'Russian') + ', short and common, like a menu item (e.g. "Шаурма с курицей", "Пицца Пепперони", "Ролл Филадельфия", "Борщ", "Рис белый варёный", "Куриная грудка жареная").\n' +
    '- NEVER split a dish that is eaten as one thing into its ingredients: shawarma, doner, burger, sandwich, pizza, sushi rolls, dumplings, soup, plov, pasta, salad are each ONE item with the whole weight. Split only foods lying separately on the plate (steak + rice + vegetables, fries next to a burger, bread, sauce, drink).\n' +
    '- Estimate grams of the visible portion from the plate (about 26 cm), cutlery, hands and packaging. For rolls, pizza slices and dumplings count the pieces.\n' +
    '- kcal, p, f, c are per 100 g, typical for Eastern European restaurants and street food. Cooked weight, not raw.\n' +
    '- If the user note below names foods or grams, trust it over the photo.\n' +
    '- If there is no food on the photo, return {"dish":"","items":[]}.\n' +
    (hint ? 'User note: ' + hint + '\n' : '');
}
function scanParse(t) {
  if (t && typeof t === 'object') return t;
  const m = String(t || '').match(/\{[\s\S]*\}/); if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) {
    try { return JSON.parse(m[0].replace(/,\s*([}\]])/g, '$1')); } catch (e2) { return null; }
  }
}
const nnum = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n * 10) / 10) : 0; };
async function scanApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = await request.text();
  if (raw.length > 1500000) return json({ error: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json' }, 400); }
  const user = await checkInit(b.init, env.BOT_TOKEN);
  if (!user) return json({ error: 'auth' }, 401);
  if (!env.AI || !env.DB || !env.BC) return json({ error: 'off' }, 503);
  const img = String(b.img || '');
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1000,}$/.test(img)) return json({ error: 'bad' }, 400);
  await statsInit(env);
  const uid = await uidOf(user.id, env.BOT_TOKEN), admin = isAdmin(env, user.id);
  const acc = await accessOf(env, uid, admin);
  if (acc.st === 'expired') return json({ error: 'pro' }, 402);
  const day = kyivDay(Date.now()), ku = 'scan:' + uid + ':' + day, ka = 'scan:all:' + day;
  const nu = +(await env.BC.get(ku)) || 0, na = +(await env.BC.get(ka)) || 0, lim = admin ? SCAN_ADMIN : SCAN_USER;
  if (nu >= lim) return json({ error: 'limit', lim }, 429);
  if (na >= SCAN_ALL && !admin) return json({ error: 'busy' }, 429);
  const l = ['ru', 'uk', 'en'].includes(b.l) ? b.l : 'ru';
  const hint = String(b.hint || '').replace(/[\u0000-\u001f<>{}]/g, ' ').slice(0, 300).trim();
  const messages = [{ role: 'user', content: [{ type: 'text', text: scanPrompt(l, hint) }, { type: 'image_url', image_url: { url: img } }] }];
  let out = null, used = '', err = '';
  for (const model of SCAN_MODELS) {
    try {
      const r = await env.AI.run(model, { messages, max_tokens: 700, temperature: 0.2 });
      out = scanParse(r && (r.response != null ? r.response : r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content));
      used = model; if (out) break;
    } catch (e) { err = String(e && e.message || e).slice(0, 200); }
  }
  if (!out) return json({ error: 'ai', detail: admin ? err : undefined }, 502);
  await env.BC.put(ku, String(nu + 1), { expirationTtl: 2 * 86400 });
  await env.BC.put(ka, String(na + 1), { expirationTtl: 2 * 86400 });
  const items = (Array.isArray(out.items) ? out.items : []).slice(0, 12).map((x) => ({
    name: String((x && x.name) || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 60).trim(),
    g: nnum(x && x.g, 3000), k: nnum(x && x.kcal, 950), p: nnum(x && x.p, 100), f: nnum(x && x.f, 100), c: nnum(x && x.c, 100),
  })).filter((x) => x.name && x.g > 0);
  return json({ dish: String(out.dish || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 60), items, conf: ['high', 'medium', 'low'].includes(out.conf) ? out.conf : '', left: lim - nu - 1, m: admin ? used : undefined });
}
/* сертификат основателя: приложение рисует картинку, сервер проверяет статус и бот присылает её в личку */
async function certApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = await request.text();
  if (raw.length > 3000000) return json({ error: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json' }, 400); }
  const user = await checkInit(b.init, env.BOT_TOKEN);
  if (!user) return json({ error: 'auth' }, 401);
  if (!env.DB || !env.BC) return json({ error: 'storage' }, 503);
  await statsInit(env);
  const uid = await uidOf(user.id, env.BOT_TOKEN);
  if (!isAdmin(env, user.id) && !(await isFounderUid(env, uid))) return json({ error: 'forbidden' }, 403);
  const rk = 'cert:' + uid;
  if (await env.BC.get(rk)) return json({ error: 'often' }, 429);
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.img || ''));
  if (!m) return json({ error: 'bad' }, 400);
  const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  const l = ['ru', 'uk', 'en'].includes(b.l) ? b.l : 'ru';
  const cap = { ru: '🐂 Твой сертификат Основателя фермы GrindPash. Ты был с нами с самого начала — спасибо!', uk: '🐂 Твій сертифікат Засновника ферми GrindPash. Ти був із нами від самого початку — дякуємо!', en: '🐂 Your GrindPash Farm Founder certificate. You were here from the very start — thank you!' }[l];
  const fd = new FormData();
  fd.append('chat_id', String(user.id)); fd.append('caption', cap);
  fd.append('document', new Blob([bin], { type: 'image/' + m[1] }), 'GrindPash_' + ({ ru: 'Сертификат_основателя', uk: 'Сертифікат_засновника', en: 'Founder_Certificate' }[l]) + (m[1] === 'png' ? '.png' : '.jpg'));
  const r = await (await fetch('https://api.telegram.org/bot' + env.BOT_TOKEN + '/sendDocument', { method: 'POST', body: fd })).json();
  if (!r.ok) return json({ error: 'send', d: r.description || '' }, 502);
  await env.BC.put(rk, '1', { expirationTtl: 600 });
  return json({ ok: true });
}
/* предложение своего упражнения; админ может скрыть (op: 'hide') */
async function exSugApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = await request.text();
  if (raw.length > 6000) return json({ error: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json' }, 400); }
  const user = await checkInit(b.init, env.BOT_TOKEN);
  if (!user) return json({ error: 'auth' }, 401);
  if (!env.DB) return json({ error: 'storage' }, 503);
  await statsInit(env);
  if (b.op === 'hide') {
    if (!isAdmin(env, user.id)) return json({ error: 'forbidden' }, 403);
    await env.DB.prepare('UPDATE ex_sug SET st = 1 WHERE k = ?1').bind(String(b.k || '').slice(0, 60)).run();
    return json({ ok: true });
  }
  const clean = (v, n) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  const name = clean(b.n, 40), p = clean(b.p, 12), eq = clean(b.eq, 20);
  if (name.length < 3 || !/^[a-z]+$/.test(p)) return json({ error: 'bad' }, 400);
  const k = name.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 60);
  const uid = await uidOf(user.id, env.BOT_TOKEN), now = Date.now();
  const mine = await env.DB.prepare('SELECT COUNT(*) c FROM ex_sug_u WHERE uid = ?1').bind(uid).first();
  if (mine && mine.c >= 60) return json({ ok: true, skip: 1 });
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO ex_sug_u (k, uid) VALUES (?1, ?2)').bind(k, uid).run();
  if (!ins.meta || !ins.meta.changes) return json({ ok: true });
  await env.DB.prepare('INSERT INTO ex_sug (k, name, p, eq, n, first, last) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5) ON CONFLICT(k) DO UPDATE SET n = n + 1, last = ?5').bind(k, name, p, eq, now).run();
  return json({ ok: true });
}
const PERIOD_MS = { weekly: 7, monthly: 31, quarterly: 92, '3months': 92, half_year: 183, halfyear: 183, '6months': 183, yearly: 366, annual: 366, annually: 366, year: 366 };
async function tributeApi(request, env) {
  if (request.method !== 'POST') return new Response('ok', { status: 200, headers: TEXT });
  const raw = await request.text();
  if (raw.length > 20000) return new Response('size', { status: 413 });
  if (!env.TRIBUTE_KEY) return new Response('no key', { status: 503 });
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(env.TRIBUTE_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(raw));
  const got = String(request.headers.get('trbt-signature') || '').trim();
  const b64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
  if (!got || (got.toLowerCase() !== hex(sig) && got !== b64)) return new Response('bad signature', { status: 401 });
  let e; try { e = JSON.parse(raw); } catch (x) { return new Response('json', { status: 400 }); }
  const name = String(e.name || e.event || '').toLowerCase().replace(/[^a-z]/g, '');
  const p = e.payload || {};
  const tid = Number(p.telegram_user_id);
  if (!env.DB) return new Response('ok', { status: 200 });
  await statsInit(env);
  const uid = Number.isFinite(tid) && tid > 0 ? await uidOf(tid, env.BOT_TOKEN) : '';
  const period = String(p.period || '').toLowerCase();
  const amount = Math.round(Number(p.amount || p.price) || 0), cur = String(p.currency || '').slice(0, 5);
  await env.DB.prepare('INSERT INTO pay_log (ts, name, uid, period, amount, currency) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(Date.now(), name.slice(0, 40), uid, period.slice(0, 20), amount, cur).run();
  const exp = Date.parse(p.expires_at || '');
  const recurring = PERIOD_MS[period.replace(/[^a-z0-9_]/g, '')];
  let until = 0, kind = period || 'sub';
  if (name === 'newsubscription' || name === 'renewedsubscription') {
    if (!recurring && !Number.isFinite(exp)) { until = LIFETIME; kind = 'lifetime'; }
    else if (!recurring && /one|once|life|forever/.test(period)) { until = LIFETIME; kind = 'lifetime'; }
    else until = (Number.isFinite(exp) ? exp : Date.now() + recurring * 864e5) + 7 * 864e5; /* +7 дней: столько Tribute повторяет неудачное списание. Отмена (ниже) возвращает точную дату */
  } else if (name === 'cancelledsubscription') {
    until = Number.isFinite(exp) ? exp : Date.now();
  }
  if (uid && until) {
    if (name === 'cancelledsubscription') await env.DB.prepare('UPDATE subs SET until = MIN(until, ?2), kind = \'cancelled\', upd = ?3 WHERE uid = ?1 AND kind <> \'lifetime\'').bind(uid, until, Date.now()).run();
    else await env.DB.prepare('INSERT INTO subs (uid, until, kind, upd) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(uid) DO UPDATE SET until = MAX(subs.until, excluded.until), kind = CASE WHEN subs.kind = \'lifetime\' THEN subs.kind ELSE excluded.kind END, upd = excluded.upd')
      .bind(uid, until, kind, Date.now()).run();
  }
  /* спасибо человеку и уведомление владельцу */
  const money = amount ? ' — ' + (amount / 100).toFixed(2) + ' ' + cur.toUpperCase() : '';
  const thanks = name === 'newsubscription' ? '⭐ Добро пожаловать в Ферма PRO! Всё открыто — заходи и паши 🐂'
    : name.includes('donation') && name !== 'cancelleddonation' ? '🌾 Спасибо, что покормил быка! Ферма живёт благодаря тебе 🐂' : '';
  if (thanks && tid) await tg(env, 'sendMessage', { chat_id: tid, text: thanks, reply_markup: { inline_keyboard: [[{ text: '🐂 Открыть ферму', web_app: { url: 'https://spash4.github.io/grindpash/' } }]] } }).catch(() => {});
  const label = { newsubscription: '💰 Новая подписка', renewedsubscription: '🔁 Продление', cancelledsubscription: '❌ Отмена подписки', newdonation: '🌾 Донат', recurrentdonation: '🌾 Регулярный донат' }[name];
  if (label) for (const a of String(env.ADMIN_IDS || '').split(',').map((x) => x.trim()).filter(Boolean)) await tg(env, 'sendMessage', { chat_id: Number(a), text: label + (period ? ' (' + period + ')' : '') + money }).catch(() => {});
  return new Response('ok', { status: 200 });
}

async function adminApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  let b; try { b = JSON.parse(await request.text()); } catch (e) { return json({ error: 'json' }, 400); }
  const user = await checkInit(b.init, env.BOT_TOKEN);
  if (!user) return json({ error: 'auth' }, 401);
  if (!isAdmin(env, user.id)) return json({ error: 'forbidden' }, 403);
  if (!env.DB) return json({ error: 'storage' }, 503);
  await statsInit(env);
  const now = Date.now(), today = kyivDay(now), d = (n) => kyivDay(now - n * 864e5);
  const d7 = d(6), d14 = d(13), d30 = d(29);
  const seg = "CASE WHEN last_workout_day >= ?1 THEN 'train' WHEN open_days <= 1 AND workouts = 0 AND last_day < ?2 THEN 'once' WHEN last_day >= ?1 THEN 'look' ELSE 'gone' END";
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  const r = await env.DB.batch([
    q('SELECT COUNT(*) n, SUM(first_day = ?1) nt, SUM(last_day = ?1) at, SUM(last_day >= ?2) a7, SUM(last_day >= ?3) a30, SUM(workouts) w FROM users', today, d7, d30),
    q('SELECT ' + seg + ' s, COUNT(*) n FROM users GROUP BY s', d14, today),
    q('SELECT country c, COUNT(*) n, SUM(last_workout_day >= ?1) t, SUM(last_day >= ?2) a FROM users GROUP BY country ORDER BY n DESC LIMIT 40', d14, d7),
    q('SELECT lang l, COUNT(*) n FROM users GROUP BY lang ORDER BY n DESC'),
    q('SELECT platform p, COUNT(*) n FROM users GROUP BY platform ORDER BY n DESC'),
    q('SELECT day, COUNT(*) a, SUM(workouts) w, SUM(opens) s FROM act WHERE day >= ?1 GROUP BY day', d30),
    q('SELECT first_day day, COUNT(*) n FROM users WHERE first_day >= ?1 GROUP BY first_day', d30),
    q('SELECT SUM(workouts) w FROM act WHERE day >= ?1', d7),
    q('SELECT SUM(CASE WHEN day = ?1 THEN opens ELSE 0 END) st, SUM(opens) s7 FROM act WHERE day >= ?2', today, d7),
    q('SELECT k, name, p, eq, n, last FROM ex_sug WHERE st = 0 ORDER BY n DESC, last DESC LIMIT 60'),
    /* ферма: основатели, пришедшие после ворот, пробная неделя, оплаты */
    q('SELECT SUM(seen < ?1) f, SUM(seen >= ?1) a, SUM(seen >= ?1 AND seen > ?2) tr, SUM(seen >= ?1 AND seen > ?3) a7 FROM acc', GATE_AT, now - TRIAL_MS, now - 7 * 864e5),
    q('SELECT COUNT(*) n, SUM(s.until > ?2) act, SUM(s.kind = \'lifetime\') life, SUM(a.seen >= ?1) aft, SUM(a.seen >= ?1 AND a.seen <= ?3) aftDone FROM subs s LEFT JOIN acc a ON a.uid = s.uid', GATE_AT, now, now - TRIAL_MS),
    q('SELECT kind k, COUNT(*) n, SUM(until > ?1) act FROM subs GROUP BY kind ORDER BY n DESC', now),
    q("SELECT (name LIKE '%donation%') don, currency c, COUNT(*) n, SUM(amount) s FROM pay_log WHERE amount > 0 GROUP BY don, currency"),
    q("SELECT COUNT(*) n FROM acc a WHERE a.seen >= ?1 AND a.seen <= ?2 AND NOT EXISTS (SELECT 1 FROM subs s WHERE s.uid = a.uid AND s.until > ?3)", GATE_AT, now - TRIAL_MS, now),
  ]);
  const days = {};
  for (let i = 29; i >= 0; i--) days[d(i)] = { day: d(i), a: 0, w: 0, n: 0, s: 0 };
  r[5].results.forEach((x) => { if (days[x.day]) { days[x.day].a = x.a; days[x.day].w = x.w || 0; days[x.day].s = x.s || 0; } });
  r[6].results.forEach((x) => { if (days[x.day]) days[x.day].n = x.n; });
  const segs = { train: 0, look: 0, once: 0, gone: 0 };
  r[1].results.forEach((x) => { segs[x.s] = x.n; });
  return json({ ok: true, today, total: r[0].results[0], w7: (r[7].results[0] || {}).w || 0, sess: r[8].results[0] || {}, segs, exsug: r[9].results, farm: { acc: r[10].results[0] || {}, subs: r[11].results[0] || {}, kinds: r[12].results, money: r[13].results, lost: (r[14].results[0] || {}).n || 0, gate: GATE_AT, trialDays: Math.round(TRIAL_MS / 864e5) }, countries: r[2].results, langs: r[3].results, platforms: r[4].results, days: Object.values(days) });
}

/* ---------- напоминания тренера (KV, привязка BC; данные в metadata ключа rem:<id>) ----------
 * Приложение присылает расписание: дни недели и названия тренировок, часовой пояс.
 * Cron раз в час. Максимум 2 сообщения в день и только в два окна по времени человека (тихие часы 22–8 не трогаем):
 *  9:00 — сегодня тренировка / возвращение после 3, 7, 14 дней без зала (+ в понедельник: взвеситься);
 *  20:00 — пропущенная сегодня тренировка / завтра тренировка (+ в воскресенье итог недели, + еда не записана).
 * Приложение присылает: lw — дата последней тренировки, fd — первый день, lf — последний день с едой,
 * wt — когда обновлял вес, sv — режим «Без пощады» (18+), w7/p7 — тренировки и рекорды за 7 дней.
 * Если человек не открывал приложение 21 день, напоминания не шлём. Если бот заблокирован — подписка удаляется.
 */
const REM = {
  ru: {
    today: ['🔔 Сегодня тренировка: <b>%t</b>. Не пропусти.', '🔔 Сегодня по плану <b>%t</b>. Зал ждёт, отмазки не принимаются.', '🔔 Бык, сегодня <b>%t</b>. Наушники, вода, полотенце — и погнали.', '🔔 Сегодня твой день: <b>%t</b>. Поешь за 1,5–2 часа до зала.', '🔔 Тренировка сегодня — <b>%t</b>. Жду хотя бы +1 повтор в каждом упражнении.'],
    tomorrow: ['Завтра тренировка: <b>%t</b>. Ляг пораньше и добери белок.', 'Напоминаю: завтра <b>%t</b>. Восстанавливайся, чтобы прийти злым.', 'Завтра по плану <b>%t</b>. Сон 7–9 часов — это тоже тренировка.', 'Готовься, завтра <b>%t</b>. Сегодня поешь нормально, чтобы были силы.'],
  },
  uk: {
    today: ['🔔 Сьогодні тренування: <b>%t</b>. Не пропусти.', '🔔 Сьогодні за планом <b>%t</b>. Зал чекає, відмазки не приймаються.', '🔔 Бику, сьогодні <b>%t</b>. Навушники, вода, рушник — і погнали.', '🔔 Сьогодні твій день: <b>%t</b>. Поїж за 1,5–2 години до залу.', '🔔 Тренування сьогодні — <b>%t</b>. Чекаю хоча б +1 повтор у кожній вправі.'],
    tomorrow: ['Завтра тренування: <b>%t</b>. Ляж раніше й добери білок.', 'Нагадую: завтра <b>%t</b>. Відновлюйся, щоб прийти злим.', 'Завтра за планом <b>%t</b>. Сон 7–9 годин — це теж тренування.', 'Готуйся, завтра <b>%t</b>. Сьогодні поїж нормально, щоб були сили.'],
  },
  en: {
    today: ['🔔 Workout today: <b>%t</b>. Don\'t skip it.', '🔔 On the plan today: <b>%t</b>. The gym is waiting, no excuses.', '🔔 Bull, today is <b>%t</b>. Headphones, water, towel — let\'s go.', '🔔 Today\'s your day: <b>%t</b>. Eat 1.5–2 hours before the gym.', '🔔 Workout today — <b>%t</b>. I want at least +1 rep on every exercise.'],
    tomorrow: ['Workout tomorrow: <b>%t</b>. Go to bed early and hit your protein.', 'Reminder: <b>%t</b> tomorrow. Recover so you show up hungry.', 'Tomorrow\'s plan: <b>%t</b>. 7–9 hours of sleep is training too.', 'Get ready, <b>%t</b> tomorrow. Eat properly today so you\'ve got energy.'],
  },
};
const REM2 = {
  ru: {
    missed: ['Сегодня по плану: <b>%t</b>. Тренировку в приложении не вижу. Ещё не поздно — а если сделал, отметь.', 'День тренировки, а записи нет. Тренировка сама себя не сделает: <b>%t</b> ждёт.', 'Пропустил <b>%t</b>? Один пропуск — случайность, два — привычка. Завтра без вариантов.'],
    missedSv: ['Сегодня по плану была тренировка — <b>%t</b>. Ты её проебал. Завтра встаёшь и идёшь, без нытья.', 'Тренировки нет. Опять. Ты что, вообще охуел? <b>%t</b> — весь день тебя ждала.', 'Пока ты лежал, кто-то сделал <b>%t</b> за тебя. Шучу — никто. Поэтому ты так и выглядишь.'],
    b3: ['3 дня без тренировок. Пауза затянулась — пора назад.', 'Три дня тишины. Мышцы не ждут, возвращайся.'],
    b7: ['Неделя без зала. Начни с лёгкой тренировки — главное прийти.', '7 дней без тренировок. Форма уходит быстрее, чем приходит. Сегодня — в зал.'],
    b14: ['Две недели без тренировок. Я всё ещё здесь. Открой приложение — начнём заново.', '14 дней. Не надо ждать понедельника — начни сегодня.'],
    b3Sv: ['Три дня на диване. Жир уже празднует.', 'Три дня без зала. Отмазки закончились? Тогда поднимай жопу.'],
    b7Sv: ['Неделя без зала. Ты сдулся или просто забил хуй?', 'Семь дней. Хочешь таким же дрыщом и остаться? Нет? Тогда в зал.'],
    b14Sv: ['Две недели. Ты там жив вообще?', '14 дней без зала. Холодец сам себя не сожжёт.'],
    plan: 'Сегодня по плану: <b>%t</b>.',
    weigh: 'Понедельник: взвесься натощак и обнови вес в профиле — я пересчитаю КБЖУ.',
    food: 'Еду за сегодня не вижу. Запиши до сна — без цифр не видно прогресса.',
    foodSv: 'Сегодня ни одной записи по еде. Жрёшь вслепую — и потом удивляешься.',
    week: 'Неделя закрыта: тренировок — <b>%n</b>.', rec: ' Рекордов — <b>%r</b> 🏆.', resp: ' Уважаю.',
    tr2: '⏳ Пробная неделя на ферме заканчивается через 2 дня. Чтобы не потерять программу и прогресс — оформи <b>Ферма PRO</b> в приложении.',
    tr1: '⏳ Сегодня последний день пробной недели. Завтра ворота закроются — оформи <b>Ферма PRO</b>, чтобы продолжить.',
    tr0: '🔒 Пробная неделя закончилась. Твои тренировки и веса сохранены — оформи <b>Ферма PRO</b>, и продолжаем.',
  },
  uk: {
    missed: ['Сьогодні за планом: <b>%t</b>. Тренування в застосунку не бачу. Ще не пізно — а якщо зробив, відміть.', 'День тренування, а запису немає. Тренування саме себе не зробить: <b>%t</b> чекає.', 'Пропустив <b>%t</b>? Один пропуск — випадковість, два — звичка. Завтра без варіантів.'],
    missedSv: ['Сьогодні за планом було тренування — <b>%t</b>. Ти його проїбав. Завтра встаєш і йдеш, без ниття.', 'Тренування немає. Знову. Ти що, взагалі охуїв? <b>%t</b> — цілий день на тебе чекало.', 'Поки ти лежав, хтось зробив <b>%t</b> за тебе. Жартую — ніхто. Тому ти так і виглядаєш.'],
    b3: ['3 дні без тренувань. Пауза затягнулася — час назад.', 'Три дні тиші. М’язи не чекають, повертайся.'],
    b7: ['Тиждень без залу. Почни з легкого тренування — головне прийти.', '7 днів без тренувань. Форма йде швидше, ніж приходить. Сьогодні — в зал.'],
    b14: ['Два тижні без тренувань. Я все ще тут. Відкрий застосунок — почнемо заново.', '14 днів. Не треба чекати понеділка — почни сьогодні.'],
    b3Sv: ['Три дні на дивані. Жир уже святкує.', 'Три дні без залу. Відмазки закінчилися? Тоді піднімай дупу.'],
    b7Sv: ['Тиждень без залу. Ти здувся чи просто забив хуй?', 'Сім днів. Хочеш таким самим дрищем і лишитися? Ні? Тоді в зал.'],
    b14Sv: ['Два тижні. Ти там живий взагалі?', '14 днів без залу. Холодець сам себе не спалить.'],
    plan: 'Сьогодні за планом: <b>%t</b>.',
    weigh: 'Понеділок: зважся натщесерце й онови вагу в профілі — я перерахую КБЖВ.',
    food: 'Їжі за сьогодні не бачу. Запиши до сну — без цифр не видно прогресу.',
    foodSv: 'Сьогодні жодного запису по їжі. Жереш наосліп — а потім дивуєшся.',
    week: 'Тиждень закрито: тренувань — <b>%n</b>.', rec: ' Рекордів — <b>%r</b> 🏆.', resp: ' Поважаю.',
    tr2: '⏳ Пробний тиждень на фермі закінчується через 2 дні. Щоб не втратити програму й прогрес — оформи <b>Ферма PRO</b> у застосунку.',
    tr1: '⏳ Сьогодні останній день пробного тижня. Завтра ворота зачиняться — оформи <b>Ферма PRO</b>, щоб продовжити.',
    tr0: '🔒 Пробний тиждень закінчився. Твої тренування й ваги збережені — оформи <b>Ферма PRO</b>, і продовжуємо.',
  },
  en: {
    missed: ['On the plan today: <b>%t</b>. I don\'t see the workout in the app. It\'s not too late — and if you did it, log it.', 'Workout day, but nothing logged. <b>%t</b> won\'t do itself.', 'Skipped <b>%t</b>? One miss is an accident, two is a habit. Tomorrow, no excuses.'],
    missedSv: ['Today\'s workout was <b>%t</b>. You fucked it up. Tomorrow you get up and go, no whining.', 'No workout. Again. Are you fucking kidding me? <b>%t</b> waited for you all day.', 'While you were lying around, someone did <b>%t</b> for you. Kidding — nobody did. That\'s why you look the way you do.'],
    b3: ['3 days without training. The break is dragging on — time to come back.', 'Three days of silence. Muscles don\'t wait. Come back.'],
    b7: ['A week without the gym. Start with an easy session — just show up.', '7 days off. You lose shape faster than you gain it. Gym today.'],
    b14: ['Two weeks without training. I\'m still here. Open the app and we start again.', '14 days. Don\'t wait for Monday — start today.'],
    b3Sv: ['Three days on the couch. The fat is throwing a party.', 'Three days without the gym. Out of excuses? Then get your ass up.'],
    b7Sv: ['A week without the gym. Did you deflate or just stop giving a fuck?', 'Seven days. Want to stay a twig forever? No? Then gym.'],
    b14Sv: ['Two weeks. Are you even alive?', '14 days without the gym. That jelly won\'t burn itself.'],
    plan: 'On the plan today: <b>%t</b>.',
    weigh: 'Monday: weigh yourself on an empty stomach and update your weight in the profile — I\'ll recalculate your macros.',
    food: 'No food logged today. Log it before bed — without numbers there\'s no progress to see.',
    foodSv: 'Not a single food entry today. Eating blind — and then acting surprised.',
    week: 'Week closed: workouts — <b>%n</b>.', rec: ' PRs — <b>%r</b> 🏆.', resp: ' Respect.',
    tr2: '⏳ Your trial week on the farm ends in 2 days. To keep your program and progress, get <b>Farm PRO</b> in the app.',
    tr1: '⏳ Today is the last day of your trial week. Tomorrow the gates close — get <b>Farm PRO</b> to keep going.',
    tr0: '🔒 Your trial week is over. Your workouts and weights are saved — get <b>Farm PRO</b> and let\'s keep going.',
  },
};
const isoD = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const dDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const rpick = (a, seed) => a[seed % a.length];

/* какое сообщение отправить человеку сейчас (h — час по его времени); null — ничего */
function remText(m, local, seed) {
  const h = local.getUTCHours(), dow = local.getUTCDay(), td = local.toISOString().slice(0, 10);
  if (h !== 9 && h !== 20) return null;
  const sched = {};
  String(m.s || '').split('|').forEach((x) => { const i = x.indexOf(':'); if (i > 0) sched[x.slice(0, i)] = x.slice(i + 1); });
  const l = REM[m.l] ? m.l : 'ru', R = REM[l], X = REM2[l], sv = !!m.sv;
  const fd = isoD(m.fd), lw = isoD(m.lw), lf = isoD(m.lf), wt = isoD(m.wt);
  const lastAct = [lw, fd].filter(Boolean).sort().pop() || '';
  const off = lastAct ? dDiff(lastAct, td) : 0;
  const tdT = sched[dow] ? esc(sched[dow]) : '', tmT = sched[(dow + 1) % 7] ? esc(sched[(dow + 1) % 7]) : '';
  let main = '', pre = '', extra = '';
  if (h === 9) {
    if (off === 3 || off === 7 || off === 14) {
      main = rpick(X['b' + off + (sv ? 'Sv' : '')], seed) + (tdT ? '\n\n' + X.plan.replace('%t', tdT) : '');
    } else if (tdT) main = '🔔 ' + rpick(R.today, seed).replace(/^🔔 /, '').replace('%t', tdT);
    if (dow === 1 && (!wt || dDiff(wt, td) >= 6) && (!fd || dDiff(fd, td) >= 6)) extra = '⚖️ ' + X.weigh;
  } else {
    if (tdT && lw !== td && fd && fd < td) main = rpick(X[sv ? 'missedSv' : 'missed'], seed).replace('%t', tdT);
    else if (tmT) main = rpick(R.tomorrow, seed).replace('%t', tmT);
    const tl = m.te ? m.te - Date.now() : null;
    if (tl !== null && tl > 864e5 && tl <= 2 * 864e5) pre = X.tr2;
    else if (tl !== null && tl > 0 && tl <= 864e5) pre = X.tr1;
    else if (tl !== null && tl <= 0 && tl > -864e5) pre = X.tr0;
    else if (dow === 0 && Date.now() - (m.u || 0) < 3 * 864e5 && (m.w7 || 0) >= 2) pre = X.week.replace('%n', m.w7) + ((m.p7 || 0) > 0 ? X.rec.replace('%r', m.p7) : '') + X.resp;
    /* еда: только тем, кто её записывает (была запись за последнюю неделю), и не поверх «пропустил тренировку» */
    if (lf && lf < td && dDiff(lf, td) <= 7 && (!main || lw === td || !tdT)) extra = '🍽 ' + (sv ? X.foodSv : X.food);
  }
  const text = [pre, main, extra].filter(Boolean).join('\n\n');
  return text || null;
}
function remKb(l) { return { inline_keyboard: [[{ text: (BTN[l] || BTN.ru).open, web_app: { url: APP_URL } }]] }; }

function cleanSched(a) {
  if (!Array.isArray(a)) return null;
  const out = [], seen = {};
  for (const x of a.slice(0, 7)) {
    const d = Number(x && x[0]), t = String((x && x[1]) || '').replace(/[<>|:]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!Number.isInteger(d) || d < 0 || d > 6 || !t || seen[d]) continue;
    seen[d] = 1; out.push(d + ':' + t);
  }
  return out.join('|');
}

async function remApi(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (!env.BC) return json({ error: 'storage' }, 503);
  const raw = await request.text();
  if (raw.length > 6000) return json({ error: 'size' }, 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'json' }, 400); }
  const user = await checkInit(b.init, env.BOT_TOKEN);
  if (!user) return json({ error: 'auth' }, 401);
  const key = 'rem:' + user.id;
  if (!b.on) { await env.BC.delete(key); return json({ ok: true, on: false }); }
  const tz = Math.round(Number(b.tz));
  if (!Number.isFinite(tz) || tz < -720 || tz > 840) return json({ error: 'tz' }, 400);
  const s = cleanSched(b.s);
  if (s === null) return json({ error: 'data' }, 400);
  const l = ['ru', 'uk', 'en'].includes(b.l) ? b.l : 'ru';
  const n = (v) => Math.max(0, Math.min(99, Math.round(Number(v) || 0)));
  const meta = { tz, s, u: Date.now(), l, lw: isoD(b.lw), fd: isoD(b.fd), lf: isoD(b.lf), wt: isoD(b.wt), sv: b.sv ? 1 : 0, w7: n(b.w7), p7: n(b.p7), te: Number(b.te) > 0 && Number(b.te) < 4e12 ? Math.round(Number(b.te)) : 0 };
  if (JSON.stringify(meta).length > 1000) return json({ error: 'size' }, 413);
  await env.BC.put(key, '', { metadata: meta });
  return json({ ok: true, on: true });
}

async function remindAll(env) {
  if (!env.BC) return;
  const now = Date.now();
  let cursor;
  do {
    const r = await env.BC.list({ prefix: 'rem:', cursor, limit: 1000 });
    for (const k of r.keys) {
      const m = k.metadata || {};
      if (now - (m.u || 0) > 21 * 864e5) continue;
      const local = new Date(now + (m.tz || 0) * 60000);
      const seed = local.getUTCDate() + Number(k.name.slice(4)) % 7;
      const text = remText(m, local, seed);
      if (!text) continue;
      const res = await tg(env, 'sendMessage', { chat_id: Number(k.name.slice(4)), text, parse_mode: 'HTML', reply_markup: remKb(m.l) });
      if (!res.ok && (res.error_code === 403 || res.error_code === 400)) await env.BC.delete(k.name);
    }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
}

const TEXT = { 'content-type': 'text/plain; charset=utf-8' };

export default {
  async fetch(request, env) {
    if (!env.BOT_TOKEN) return new Response('BOT_TOKEN не задан в настройках воркера', { status: 500, headers: TEXT });
    const url = new URL(request.url);
    if (url.pathname === '/bc' || url.pathname.startsWith('/bc/')) return barcodeApi(request, env, url);
    if (url.pathname === '/rem') return remApi(request, env);
    if (url.pathname === '/ping') return pingApi(request, env);
    if (url.pathname === '/admin') return adminApi(request, env);
    if (url.pathname === '/me') return meApi(request, env);
    if (url.pathname === '/tribute') return tributeApi(request, env);
    if (url.pathname === '/exsug') return exSugApi(request, env);
    if (url.pathname === '/cert') return certApi(request, env);
    if (url.pathname === '/scan') return scanApi(request, env);
    if (url.pathname === '/spin') return spinApi(request, env);
    const secret = await secretOf(env.BOT_TOKEN);

    if (request.method === 'GET' && url.pathname === '/setup') {
      const hook = await tg(env, 'setWebhook', {
        url: url.origin + '/webhook',
        secret_token: secret,
        allowed_updates: ['message', 'chat_member'],
      });
      const cmds = await tg(env, 'setMyCommands', {
        commands: [{ command: 'start', description: 'Добро пожаловать на ферму' }],
      });
      const ok = hook.ok && cmds.ok;
      return new Response(ok ? 'Готово: бот подключён ✅' : 'Ошибка: ' + (hook.description || cmds.description), {
        status: ok ? 200 : 500,
        headers: TEXT,
      });
    }

    if (request.method === 'POST' && url.pathname === '/webhook') {
      if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== secret) return new Response('forbidden', { status: 403 });
      let u;
      try { u = await request.json(); } catch (e) { return new Response('bad request', { status: 400 }); }
      const m = u && u.message;
      /* чат обсуждения: основателям — метка «Основатель фермы» (при сообщении или вступлении) */
      const gm = m && m.chat && (m.chat.type === 'supergroup' || m.chat.type === 'group') ? m : null;
      const cmu = u && u.chat_member;
      if (gm || cmu) {
        try {
          if (gm && (await antiSpam(env, gm))) return new Response('ok');
          if (gm) { await tagFounder(env, gm.chat.id, gm.from); for (const nm of gm.new_chat_members || []) await tagFounder(env, gm.chat.id, nm); }
          if (cmu && cmu.new_chat_member && cmu.new_chat_member.status === 'member') await tagFounder(env, cmu.chat.id, cmu.new_chat_member.user);
        } catch (e) {}
        return new Response('ok');
      }
      if (m && m.chat && m.chat.type === 'private') {
        const text = String(m.text || '').trim();
        const l = langOf(m.from && m.from.language_code), kb = keyboard(l);
        if (/^\/start(\s|$|@)/.test(text)) {
          const caption = welcome(m.from && m.from.first_name, l);
          const r = await tg(env, 'sendPhoto', { chat_id: m.chat.id, photo: PHOTO_URL, caption, parse_mode: 'HTML', reply_markup: kb });
          if (!r.ok) await tg(env, 'sendMessage', { chat_id: m.chat.id, text: caption, parse_mode: 'HTML', reply_markup: kb });
        } else if (l !== 'ru') {
          const o = OTHER[l];
          await tg(env, 'sendMessage', { chat_id: m.chat.id, text: o[Math.floor(Math.random() * o.length)], reply_markup: { inline_keyboard: [kb.inline_keyboard[0]] } });
        } else {
          const r = answer(text);
          await tg(env, 'sendMessage', { chat_id: m.chat.id, text: r.text, reply_markup: r.kb === 'both' ? KEYBOARD : APP_ONLY });
        }
      }
      return new Response('ok');
    }

    return new Response('GrindPash bot', { status: 404, headers: TEXT });
  },
  async scheduled(event, env, ctx) {
    if (env.BOT_TOKEN) ctx.waitUntil(remindAll(env));
  },
};
