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
];
let statsReady = false;
async function statsInit(env) {
  if (statsReady) return;
  await env.DB.batch(STATS_SQL.map((q) => env.DB.prepare(q)));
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
  ]);
  const days = {};
  for (let i = 29; i >= 0; i--) days[d(i)] = { day: d(i), a: 0, w: 0, n: 0, s: 0 };
  r[5].results.forEach((x) => { if (days[x.day]) { days[x.day].a = x.a; days[x.day].w = x.w || 0; days[x.day].s = x.s || 0; } });
  r[6].results.forEach((x) => { if (days[x.day]) days[x.day].n = x.n; });
  const segs = { train: 0, look: 0, once: 0, gone: 0 };
  r[1].results.forEach((x) => { segs[x.s] = x.n; });
  return json({ ok: true, today, total: r[0].results[0], w7: (r[7].results[0] || {}).w || 0, sess: r[8].results[0] || {}, segs, countries: r[2].results, langs: r[3].results, platforms: r[4].results, days: Object.values(days) });
}

/* ---------- напоминания тренера (KV, привязка BC; данные в metadata ключа rem:<id>) ----------
 * Приложение присылает расписание: дни недели и названия тренировок, часовой пояс.
 * Cron раз в час: в 9:00 по времени человека — «сегодня тренировка», в 20:00 — «завтра тренировка».
 * Если человек не открывал приложение 14 дней, напоминания не шлём. Если бот заблокирован — подписка удаляется.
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
  await env.BC.put(key, '', { metadata: { tz, s, u: Date.now(), l } });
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
      if (!m.s || now - (m.u || 0) > 14 * 864e5) continue;
      const local = new Date(now + (m.tz || 0) * 60000), h = local.getUTCHours(), dow = local.getUTCDay();
      const sched = {};
      String(m.s).split('|').forEach((x) => { const i = x.indexOf(':'); if (i > 0) sched[x.slice(0, i)] = x.slice(i + 1); });
      let text = null;
      const seed = local.getUTCDate() + Number(k.name.slice(4)) % 7;
      const R = REM[m.l] || REM.ru;
      if (h === 9 && sched[dow]) text = R.today[seed % R.today.length].replace('%t', esc(sched[dow]));
      else if (h === 20 && sched[(dow + 1) % 7]) text = R.tomorrow[seed % R.tomorrow.length].replace('%t', esc(sched[(dow + 1) % 7]));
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
    const secret = await secretOf(env.BOT_TOKEN);

    if (request.method === 'GET' && url.pathname === '/setup') {
      const hook = await tg(env, 'setWebhook', {
        url: url.origin + '/webhook',
        secret_token: secret,
        allowed_updates: ['message'],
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
