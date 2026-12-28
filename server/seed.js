// Seed data for the self-hosted PageTurn Reader backend.
// All texts are short original/adapted public-domain excerpts written for demo purposes.

const EXAM_MAP = {
  dollar: ['中考', '高考'], present: ['中考'], count: ['中考'], street: ['中考'], window: ['中考'],
  beautiful: ['中考'], hair: ['中考'], shop: ['中考'], tomorrow: ['中考'], christmas: ['中考'],
  buy: ['中考'], looked: ['中考'], stood: ['中考'], knew: ['中考'], long: ['中考'],
  statue: ['高考'], swallow: ['高考'], kindness: ['中考'], praise: ['中考', '高考'],
  cheese: ['中考'], tortoise: ['高考'], race: ['中考'], storm: ['中考', '高考'],
  lighthouse: ['高考'], traveller: ['高考'], letter: ['中考'], promise: ['中考', '高考'],
  prince: ['中考'], city: ['中考'], night: ['中考'], gold: ['中考'], eyes: ['中考'],
};

function tokenize(text, startId) {
  const words = [];
  let id = startId;
  const parts = text.match(/\s+|[A-Za-z0-9’'-]+|[^A-Za-z0-9\s]/g) || [text];
  for (const part of parts) {
    let type = 0;
    if (/^\s+$/.test(part)) type = 1;
    else if (!/^[A-Za-z0-9’'-]+$/.test(part)) type = 2;
    const exams = type === 0 ? (EXAM_MAP[part.toLowerCase()] || []) : [];
    words.push({ id: id++, text: part, exams, relationIds: null, type });
  }
  return { words, nextId: id };
}

function makeContent(paragraphs, startId) {
  let id = startId;
  const out = [];
  for (const p of paragraphs) {
    const sentences = [];
    for (const s of p) {
      const sentenceId = id++;
      const { words, nextId } = tokenize(s.text, id);
      id = nextId;
      sentences.push({
        id: sentenceId,
        relationIds: null,
        text: s.text,
        explain: null,
        translate: s.translate || null,
        aiTranslate: s.translate || null,
        imgs: null,
        videos: null,
        words,
      });
    }
    out.push({ id: id++, paragraphStyle: null, relationIds: null, sentences });
  }
  return { content: { id: null, text: null, paragraphs: out }, nextId: id };
}

function buildBooks({ includeQuiz = false } = {}) {
  const books = [
    {
      id: 101,
      name: 'The Gift of the Magi',
      name_cn: '麦琪的礼物',
      author: '欧·亨利',
      author_en: 'O. Henry',
      nationality: '美国',
      grade: 600,
      grade_show_name: '高阶',
      douban_score: '9.2',
      recommend_percent: 96,
      intro_detail: '圣诞节前夜，一对清贫的年轻夫妻各自卖掉了自己最珍贵的东西，只为给对方买一份礼物。最珍贵的礼物，从来不是用金钱来衡量的。',
      tags: ['小说', '爱情', '温暖'],
      option_tags: ['经典常读'],
      chapters: [
        {
          article_id: 1001,
          chapter: 1,
          title: 'The Gift of the Magi',
          title_cn: '麦琪的礼物',
          questions: [
            {
              id: 41, question: { en: 'How much money did Della have?' },
              options: [{ text: '$1.87' }, { text: '$3.00' }], answer: [0],
            },
            {
              id: 72, question: { en: 'What did Della want to buy?' },
              options: [{ text: 'A new coat' }, { text: 'A present for Jim' }], answer: [1],
            },
          ],
          paragraphs: [
            [
              { text: 'One dollar and eighty-seven cents. That was all.', translate: '一块八毛七分钱。这就是全部了。' },
              { text: 'Della counted it three times, and still it was only one dollar and eighty-seven cents.', translate: '德拉数了三遍，还是只有一块八毛七分钱。' },
            ],
            [
              { text: 'Tomorrow would be Christmas Day, and she had only one dollar and eighty-seven cents to buy Jim a present.', translate: '明天就是圣诞节了，而她只有一块八毛七分钱给吉姆买礼物。' },
              { text: 'She sat down by the window and looked out at the grey street.', translate: '她在窗边坐下，望着灰蒙蒙的街道。' },
            ],
            [
              { text: 'Then she stood up and let down her long, beautiful hair.', translate: '然后她站起身，放下了自己一头美丽的长发。' },
              { text: 'There was a shop across the street that bought hair, and Della knew what she had to do.', translate: '街对面有一家收购头发的店铺，德拉知道自己该做什么了。' },
            ],
          ],
          cards: [
            { id: 5001, name: 'count', translate: '数；计算', explain: '<p>count 作动词表示“数数、计算”。</p><p>例句：She counted the coins three times.</p>' },
            { id: 5002, name: 'present', translate: '礼物', explain: '<p>present 作名词时可表示“礼物”，相当于 gift。</p><p>例句：He bought a present for his friend.</p>' },
          ],
        },
        {
          article_id: 1002,
          chapter: 2,
          title: 'The Gift of the Magi · Part II',
          title_cn: '麦琪的礼物（下）',
          paragraphs: [
            [
              { text: 'When Jim came home, he stopped at the door and stared at Della.', translate: '吉姆回到家时，在门口停下脚步，盯着德拉看。' },
              { text: 'His eyes were fixed upon her short hair, and he did not speak for a long time.', translate: '他的眼睛盯着她剪短的头发，很久没有说话。' },
            ],
            [
              { text: 'Jim drew a package from his coat pocket and laid it on the table.', translate: '吉姆从大衣口袋里拿出一个包裹，放在桌上。' },
              { text: 'Inside were the combs that Della had wanted for so long.', translate: '里面是德拉心仪已久的梳子。' },
            ],
            [
              { text: 'Della smiled through her tears and held out her gift to Jim.', translate: '德拉含泪微笑着，把自己的礼物递给吉姆。' },
              { text: 'They were wise, those two young people, and their love was the greatest gift of all.', translate: '这两个年轻人是有智慧的，而他们的爱就是最珍贵的礼物。' },
            ],
          ],
          cards: [
            { id: 5003, name: 'stare', translate: '凝视；盯着看', explain: '<p>stare at 表示“盯着……看”。</p><p>例句：He stared at the letter in surprise.</p>' },
            { id: 5004, name: 'package', translate: '包裹', explain: '<p>package 指包装好的包裹或盒子。</p><p>例句：A small package arrived this morning.</p>' },
          ],
        },
      ],
    },
    {
      id: 102,
      name: 'The Happy Prince',
      name_cn: '快乐王子',
      author: '奥斯卡·王尔德',
      author_en: 'Oscar Wilde',
      nationality: '英国',
      grade: 500,
      grade_show_name: '中阶',
      douban_score: '9.0',
      recommend_percent: 93,
      intro_detail: '一座城市中央的王子雕像看见了人间的苦难，在小燕子的帮助下，把身上的宝石与金片送给需要帮助的人。',
      tags: ['童话', '温情', '经典'],
      option_tags: ['入门常读'],
      chapters: [
        {
          article_id: 1003,
          chapter: 1,
          title: 'The Happy Prince',
          title_cn: '快乐王子',
          paragraphs: [
            [
              { text: 'High above the city stood the statue of the Happy Prince.', translate: '在城市的高处，矗立着快乐王子的雕像。' },
              { text: 'He was covered with thin leaves of fine gold, and for eyes he had two bright sapphires.', translate: '他身上覆盖着薄薄的金片，眼睛是两颗闪亮的蓝宝石。' },
            ],
            [
              { text: 'One night a little swallow flew over the city and rested at the feet of the statue.', translate: '一天夜里，一只小燕子飞过城市，停在雕像的脚边休息。' },
              { text: 'The Prince asked the swallow to stay and help him bring joy to the poor people below.', translate: '王子请求小燕子留下来，帮他把快乐带给下面穷苦的人们。' },
            ],
            [
              { text: 'The swallow took the great ruby from the Prince’s sword and carried it to a poor family.', translate: '小燕子从王子的剑上取下那颗大红宝石，把它送给了一户穷苦人家。' },
            ],
          ],
          cards: [
            { id: 5005, name: 'statue', translate: '雕像', explain: '<p>statue 指用石头或金属雕刻的人像。</p><p>例句：The statue stands in the middle of the square.</p>' },
            { id: 5006, name: 'swallow', translate: '燕子', explain: '<p>swallow 作名词时表示“燕子”。</p><p>例句：A swallow flew across the lake.</p>' },
          ],
        },
        {
          article_id: 1004,
          chapter: 2,
          title: 'The Happy Prince · Part II',
          title_cn: '快乐王子（下）',
          paragraphs: [
            [
              { text: 'The winter grew colder, and the little swallow began to feel weak.', translate: '冬天越来越冷，小燕子开始感到虚弱。' },
              { text: 'But he stayed by the Prince, because he loved him for his kindness.', translate: '但它仍留在王子身边，因为它爱王子的善良。' },
            ],
            [
              { text: 'The Prince gave away his last sapphire eye to help a poor child, and now he could no longer see.', translate: '王子把最后一颗蓝宝石眼睛也送给了穷孩子，现在他再也看不见了。' },
            ],
          ],
          cards: [
            { id: 5007, name: 'kindness', translate: '善良；善意', explain: '<p>kindness 是 kind 的名词形式，表示“善良、体贴”。</p><p>例句：She treated everyone with kindness.</p>' },
          ],
        },
      ],
    },
    {
      id: 103,
      name: 'Aesop’s Fables',
      name_cn: '伊索寓言',
      author: '伊索',
      author_en: 'Aesop',
      nationality: '古希腊',
      grade: 400,
      grade_show_name: '中阶',
      douban_score: '8.8',
      recommend_percent: 90,
      intro_detail: '短小精悍的寓言故事，在简单的叙述里藏着关于诚实、友谊与智慧的道理。',
      tags: ['寓言', '哲理', '入门'],
      option_tags: ['入门必读'],
      chapters: [
        {
          article_id: 1005,
          chapter: 1,
          title: 'The Fox and the Crow',
          title_cn: '狐狸和乌鸦',
          paragraphs: [
            [
              { text: 'A crow found a piece of cheese and flew into a tree to eat it.', translate: '一只乌鸦找到了一块奶酪，飞到树上准备吃掉它。' },
              { text: 'A fox saw her and wanted the cheese very much.', translate: '一只狐狸看见了，非常想得到那块奶酪。' },
            ],
            [
              { text: 'The fox praised the crow’s beautiful voice and asked her to sing.', translate: '狐狸夸赞乌鸦的嗓音动听，请她唱一首歌。' },
              { text: 'When the crow opened her mouth, the cheese fell down into the fox’s hands.', translate: '乌鸦一张嘴，奶酪就掉进了狐狸的手里。' },
            ],
          ],
          cards: [
            { id: 5008, name: 'praise', translate: '称赞；表扬', explain: '<p>praise 表示“称赞、赞美”。</p><p>例句：The teacher praised the student for his work.</p>' },
            { id: 5009, name: 'cheese', translate: '奶酪', explain: '<p>cheese 是不可数名词，表示“奶酪”。</p><p>例句：He likes bread and cheese for breakfast.</p>' },
          ],
        },
        {
          article_id: 1006,
          chapter: 2,
          title: 'The Tortoise and the Hare',
          title_cn: '龟兔赛跑',
          paragraphs: [
            [
              { text: 'A hare laughed at a tortoise for being so slow.', translate: '一只兔子嘲笑乌龟走得太慢。' },
              { text: 'The tortoise answered calmly that he could win a race against the hare.', translate: '乌龟平静地回答，说自己能在赛跑中赢过兔子。' },
            ],
            [
              { text: 'They started the race together, and soon the hare was far ahead.', translate: '他们一起出发，很快兔子就跑到了前面很远的地方。' },
              { text: 'Feeling sure of victory, the hare lay down under a tree and fell asleep.', translate: '兔子觉得胜券在握，就在树下躺下睡着了。' },
            ],
            [
              { text: 'The tortoise kept walking without stopping, and reached the finish line first.', translate: '乌龟毫不停歇地走着，第一个到达了终点。' },
            ],
          ],
          cards: [
            { id: 5010, name: 'tortoise', translate: '乌龟', explain: '<p>tortoise 指陆地上的乌龟。</p><p>例句：The tortoise moves slowly but steadily.</p>' },
            { id: 5011, name: 'race', translate: '赛跑；比赛', explain: '<p>race 可作名词表示“比赛”，也可作动词表示“赛跑”。</p><p>例句：They had a race to the river.</p>' },
          ],
        },
      ],
    },
  ];

  // Build article records
  const articles = [];
  for (const book of books) {
    for (const ch of book.chapters) {
      const { content } = makeContent(ch.paragraphs, ch.article_id * 1000);
      const article = {
        id: ch.article_id,
        grade: book.grade,
        book_version_id: book.id,
        book_id: book.id,
        chapter: ch.chapter,
        article_type: 'article',
        title: ch.title,
        title_cn: ch.title_cn,
        author: book.author,
        rewriter: null,
        source: null,
        can_read: 1,
        has_next_article: ch.chapter < book.chapters.length,
        next_article_is_online: true,
        article_info: { articleId: ch.article_id, content },
        audio_list: {},
        thumbnail: `/static/cover/${book.id}.svg`,
        cover_img: `/static/cover/${book.id}.svg`,
        words_count: content.paragraphs.reduce((n, p) => n + p.sentences.reduce((m, s) => m + s.text.split(/\s+/).length, 0), 0),
        check_status: 0,
        is_published: 1,
        online_time: '2026-12-17 00:00:00',
        book_id_ref: book.id,
        book_version: book.id,
        today_read_count: 1,
        total_read_count: 10,
        user_read_info: { is_done: 0, first_done_at: null, last_read_at: null, result: '', user_answers: null },
        favor_count: 1,
        is_user_favored: 0,
        problem_info: includeQuiz && ch.questions ? { content: { questions: ch.questions } } : null,
        summary_info: null,
        _cards: ch.cards || [],
      };
      articles.push(article);
    }
  }
  return { books, articles };
}

function buildStory({ legacy = false } = {}) {
  const lessonId = 26928;
  const p1 = 42725;
  const p2 = 42726;
  const p3 = 42727;
  const mkContent = (paras, startId) => makeContent(paras, startId).content;
  const dialogueOption = (npcId, name, paras, startId) => ({
    npcType: 2,
    relateNpc: { id: npcId, labelName: name },
    customNpcName: name,
    componentBgType: 0,
    componentBgVideo: null,
    componentBgImg: '/h5/static/bg/story.svg',
    childNpcAudioMap: null,
    childNpcAudioListMap: null,
    dialogueFileType: 2,
    imgs: null,
    audios: [],
    audioList: {},
    relateAnimate: null,
    activeAnimates: [],
    content: mkContent(paras, startId),
    dialogueVideo: null,
  });
  const page1 = {
    id: p1,
    lessonId,
    seqNo: 1,
    name: '灯塔下的陌生人',
    attrs: { dialogueType: 2, continuePlay: false, changeSectionId: false },
    items: [{
      id: 100001,
      comName: 'dialogueBranchCom',
      type: 2,
      dialogueData: {
        dialogueImg: null,
        dialogueOptions: [
          dialogueOption(11, '旅人', [
            [{ text: 'The storm was loud, and a stranger knocked at the lighthouse door.', translate: '暴风雨呼啸，一位陌生人敲响了灯塔的门。' }],
            [{ text: '“Please let me in,” he said. “I am looking for a light I lost long ago.”', translate: '“请让我进去，”他说，“我在寻找很久以前丢失的一束光。”' }],
          ], 7000000),
          dialogueOption(12, '守灯人', [
            [{ text: 'The keeper opened the door and saw a traveller covered in rain.', translate: '守灯人打开门，看见一位浑身湿透的旅人。' }],
            [{ text: '“Come in,” she said. “The sea is angry tonight.”', translate: '“进来吧，”她说，“今晚的大海很生气。”' }],
          ], 7100000),
        ],
      },
      asideData: null,
      selectData: null,
      componentBgType: 0,
      componentBgVideo: null,
      componentBgImg: '/h5/static/bg/story.svg',
    }],
    audio_list: {},
  };
  const page2 = {
    id: p2,
    lessonId,
    seqNo: 2,
    name: '灯塔里的旧信',
    attrs: { dialogueType: 1, continuePlay: false, changeSectionId: false },
    items: [{
      id: 100002,
      comName: 'dialogueBranchCom',
      type: 1,
      dialogueData: null,
      asideData: {
        content: mkContent([
          [{ text: 'On the table lay an old letter, its ink faded by salt and time.', translate: '桌上放着一封旧信，墨迹被盐和时光磨得发白。' }],
          [{ text: 'It spoke of a ship that never returned and a promise to keep the lamp burning.', translate: '信里提到一艘再未归来的船，以及一个让灯塔长明的约定。' }],
        ], 7200000),
        audio_list: {},
        relationMap: { phrase: null, sentence: null, word: null },
      },
      selectData: null,
      componentBgType: 0,
      componentBgVideo: null,
      componentBgImg: '/h5/static/bg/story.svg',
    }],
    audio_list: {},
  };
  const page3 = {
    id: p3,
    lessonId,
    seqNo: 3,
    name: '灯亮着',
    attrs: { dialogueType: 1, continuePlay: false, changeSectionId: false },
    items: [{
      id: 100003,
      comName: 'ending',
      titleCn: '灯亮着',
      contentCn: '暴风雨过去，灯塔的光重新照亮海面。旅人终于找到了他丢失的那束光。',
      img: [],
      componentBgType: 0,
      componentBgVideo: null,
      componentBgImg: null,
    }],
    audio_list: {},
  };
  const article = {
    id: 3001,
    grade: 500,
    book_version_id: 201,
    book_id: 201,
    chapter: 1,
    article_type: 'interactive_version',
    title: 'The Lantern Keeper',
    title_cn: '守灯人',
    author: '原创',
    rewriter: null,
    source: null,
    can_read: 1,
    has_next_article: false,
    next_article_is_online: true,
    article_info: {
      articleId: 3001,
      graphMap: {
        nodes: [
          { id: p1, lessonId, pageIsChapterStartPoint: true },
          { id: p2, lessonId, pageIsChapterStartPoint: false },
          { id: p3, lessonId, pageIsChapterStartPoint: false },
        ],
        edges: [
          { source: p1, target: p2, sourceLessonId: lessonId, targetLessonId: lessonId, type: 'pageToPage' },
          { source: p2, target: p3, sourceLessonId: lessonId, targetLessonId: lessonId, type: 'pageToPage' },
        ],
      },
      cultureCards: [],
      pages: [page1, page2, page3],
      relationMap: { phrase: null, sentence: null, word: null },
    },
    audio_list: {},
    thumbnail: '/static/cover/201.svg',
    cover_img: '/static/cover/201.svg',
    words_count: 420,
    check_status: 0,
    is_published: 1,
    online_time: '2026-12-17 00:00:00',
    today_read_count: 1,
    total_read_count: 1,
    user_read_info: { is_done: 0, first_done_at: null, last_read_at: null, result: '', user_answers: null },
    favor_count: 0,
    is_user_favored: 0,
    problem_info: { content: { sku_name: 'mint', questions: [] } },
    summary_info: null,
    _cards: [],
  };
  // Keep an exact copy of the original seed available so startup can upgrade
  // only untouched demo content, even if another book also uses ID 201.
  if (legacy) return { article };

  const alternate = 42728;
  const option = (text, translate, pageId, startId, flashes) => ({
    content: mkContent([[{ text, translate }]], startId),
    nextPage: pageId, nextPageItems: [lessonId, pageId], audios: [], optionConditionList: [],
    capacityList: [{ capacityId: 'flashes', capacityValue: flashes }],
  });
  page2.items.push({
    id: 100004, comName: 'dialogueBranchCom', type: 3,
    componentBgImg: '/h5/static/bg/story.svg',
    selectData: {
      stemContent: mkContent([[{
        text: 'Three short flashes came from the dark sea. How should the keeper answer?',
        translate: '漆黑的海面上闪了三下。守灯人该怎么回应？',
      }]], 7300000),
      options: [
        option('Keep the light steady, as the letter asked.', '遵守信里的约定，让灯一直亮着。', p3, 7400000, 0),
        option('Send three flashes back.', '也闪三次，回应海上的信号。', alternate, 7500000, 3),
      ],
    },
  });
  article.sku_lesson_id = lessonId;
  article.sku_chapter_attrs = {
    capacityInformation: { capacitys: [{
      id: 'flashes', label: '闪光次数', labelEn: 'Flashes', defaultNumer: 0, capacityMode: 'person',
      description: '守灯人用灯光回应海上信号的次数。',
    }] },
    taskInformation: { tasks: [{
      id: 6102, name: 'Keep the Promise', description: '遵守旧信里的约定，让灯光保持常亮。',
      startTrigger: { pageId: p2, componentId: 100002, triggerType: 'enterComponent' },
      endTrigger: { endList: [{ pageId: p2, componentId: 100004, triggerType: 'clickNext' }] },
      activeValues: [{ categoryId: 'flashes' }],
      judgements: {
        success: { groups: [{ conditions: [{ categoryId: 'flashes', operator: 'eq', value: 0 }] }] },
        failure: { groups: [{ conditions: [{ categoryId: 'flashes', operator: 'gt', value: 0 }] }] },
      },
      result: { page: { pageId: p3 } }, failureResult: { page: { pageId: alternate } },
    }] },
  };
  article.article_info.cultureCards = [{
    id: 6101,
    cardBody: {
      title: '海上的暗号', enTitle: 'A signal at sea', subTitle: 'keep the light steady',
      bodyText: '信里说的 steady 是“稳定不变的”。守灯人要在两种信号之间做选择。常亮的灯遵守了旧约，三次闪光则回答了今夜的来信。',
      shadeImgs: [{ url: '/h5/static/bg/story.svg' }], landmarkImgs: [],
    },
  }];
  article.article_info.pages.push({
    ...page3, id: alternate, seqNo: 4, name: '海上的回信',
    items: [{
      ...page3.items[0], id: 100005, titleCn: '海上的回信',
      contentCn: '灯光闪了三下。雾里传来一声汽笛，旅人把信翻了过来。背面写着那艘船的名字，和今天的日期。',
    }],
  });
  article.article_info.graphMap.nodes.push({ id: alternate, lessonId, pageIsChapterStartPoint: false });
  article.article_info.graphMap.edges.push({
    source: p2, target: alternate, sourceLessonId: lessonId, targetLessonId: lessonId, type: 'pageToPage',
  });
  const choice = page2.items[1].selectData;
  const texts = [
    ...page1.items[0].dialogueData.dialogueOptions.map((item) => item.content),
    page2.items[0].asideData.content, choice.stemContent, ...choice.options.map((item) => item.content),
  ];
  article.words_count = texts.flatMap((text) => text.paragraphs).flatMap((p) => p.sentences)
    .reduce((count, sentence) => count + sentence.words.filter((word) => word.type === 0).length, 0);
  return { article };
}

module.exports = { buildBooks, buildStory };
