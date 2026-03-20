/**
 * 背单词应用 - 主逻辑
 */

// ==================== 全局状态 ====================
const AppState = {
    words: [], // 加载的单词库
    records: {}, // 记忆记录
    settings: {
        dailyNewWords: 10,
        dailyReviewLimit: 100,
        initialInterval: 1,
        maxInterval: 30,
        pronunciation: 'uk'
    },
    studyQueue: [],
    currentIndex: 0,
    quizWords: [],
    quizIndex: 0,
    quizAnswers: [],
    dictationWords: [],
    dictationIndex: 0,
    dictationAnswers: []
};

// ==================== 工具函数 ====================
const Utils = {
    // 获取今天开始的时间戳
    getTodayStart() {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    },

    // 获取明天开始的时间戳
    getTomorrowStart() {
        const today = this.getTodayStart();
        return today + 24 * 60 * 60 * 1000;
    },

    // 获取本周开始的时间戳
    getWeekStart() {
        const now = new Date();
        const day = now.getDay();
        const diff = now.getDate() - day + (day === 0 ? -6 : 1);
        return new Date(now.setDate(diff)).setHours(0, 0, 0, 0);
    },

    // 格式化日期
    formatDate(timestamp) {
        const date = new Date(timestamp);
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    },

    // 生成唯一ID
    generateId() {
        return 'word_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    },

    // 打乱数组
    shuffleArray(array) {
        const arr = [...array];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }
};

// ==================== 存储模块 ====================
const Storage = {
    // 存储键名
    KEYS: {
        RECORDS: 'beidanci_records',
        SETTINGS: 'beidanci_settings',
        STATS: 'beidanci_stats'
    },

    // 初始化存储
    init() {
        if (!localStorage.getItem(this.KEYS.RECORDS)) {
            localStorage.setItem(this.KEYS.RECORDS, JSON.stringify({}));
        }
        if (!localStorage.getItem(this.KEYS.SETTINGS)) {
            localStorage.setItem(this.KEYS.SETTINGS, JSON.stringify(AppState.settings));
        }
        if (!localStorage.getItem(this.KEYS.STATS)) {
            localStorage.setItem(this.KEYS.STATS, JSON.stringify({
                totalStudyDays: 0,
                firstStudyDate: null,
                lastStudyDate: null,
                maxStreak: 0,
                currentStreak: 0
            }));
        }
    },

    // 加载记录
    loadRecords() {
        const data = localStorage.getItem(this.KEYS.RECORDS);
        AppState.records = JSON.parse(data) || {};
    },

    // 保存记录
    saveRecords() {
        localStorage.setItem(this.KEYS.RECORDS, JSON.stringify(AppState.records));
    },

    // 加载设置
    loadSettings() {
        const data = localStorage.getItem(this.KEYS.SETTINGS);
        if (data) {
            AppState.settings = { ...AppState.settings, ...JSON.parse(data) };
        }
    },

    // 保存设置
    saveSettings() {
        localStorage.setItem(this.KEYS.SETTINGS, JSON.stringify(AppState.settings));
    },

    // 获取统计
    getStats() {
        const data = localStorage.getItem(this.KEYS.STATS);
        return JSON.parse(data) || {};
    },

    // 更新统计
    updateStats() {
        const stats = this.getStats();
        const today = Utils.getTodayStart();
        const yesterday = today - 24 * 60 * 60 * 1000;

        if (!stats.firstStudyDate) {
            stats.firstStudyDate = today;
            stats.totalStudyDays = 1;
        }

        if (stats.lastStudyDate !== today) {
            // 检查是否连续
            if (stats.lastStudyDate === yesterday) {
                stats.currentStreak++;
            } else if (stats.lastStudyDate !== today) {
                stats.currentStreak = 1;
            }

            stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
            stats.totalStudyDays++;
            stats.lastStudyDate = today;

            localStorage.setItem(this.KEYS.STATS, JSON.stringify(stats));
        }
    }
};

// ==================== 词库模块 ====================
const WordLibrary = {
    // 加载词库
    async load() {
        try {
            const response = await fetch('data/words.json');
            const data = await response.json();

            // 扁平化所有单词
            AppState.words = [];
            data.categories.forEach(cat => {
                cat.words.forEach(word => {
                    word.category = cat.name;
                    AppState.words.push(word);
                });
            });

            console.log(`已加载 ${AppState.words.length} 个单词`);
            return true;
        } catch (error) {
            console.error('加载词库失败:', error);
            return false;
        }
    },

    // 获取单词
    getWord(id) {
        return AppState.words.find(w => w.id === id);
    },

    // 获取未学习的单词
    getUnlearnedWords() {
        return AppState.words.filter(w => !AppState.records[w.id]);
    },

    // 获取需要复习的单词
    getReviewableWords() {
        const now = Date.now();
        return AppState.words.filter(w => {
            const record = AppState.records[w.id];
            if (!record) return false;
            return record.nextReviewTime <= now;
        });
    },

    // 获取今日待复习单词
    getTodayReviewWords() {
        const todayEnd = Utils.getTomorrowStart();
        return AppState.words.filter(w => {
            const record = AppState.records[w.id];
            if (!record) return false;
            return record.nextReviewTime < todayEnd;
        });
    },

    // 获取明日待复习单词
    getTomorrowReviewWords() {
        const todayStart = Utils.getTodayStart();
        const tomorrowStart = Utils.getTomorrowStart();
        const tomorrowEnd = tomorrowStart + 24 * 60 * 60 * 1000;

        return AppState.words.filter(w => {
            const record = AppState.records[w.id];
            if (!record) return false;
            return record.nextReviewTime >= tomorrowStart && record.nextReviewTime < tomorrowEnd;
        });
    },

    // 获取本周待复习单词
    getWeekReviewWords() {
        const weekEnd = Utils.getWeekStart() + 7 * 24 * 60 * 60 * 1000;
        return AppState.words.filter(w => {
            const record = AppState.records[w.id];
            if (!record) return false;
            return record.nextReviewTime < weekEnd;
        });
    },

    // 获取今日新词（根据设置数量）
    getTodayNewWords() {
        const unlearned = this.getUnlearnedWords();
        const limit = AppState.settings.dailyNewWords;

        // 随机选取
        return Utils.shuffleArray(unlearned).slice(0, limit);
    },

    // 获取记忆统计
    getMemoryStats() {
        let learned = 0, mastered = 0, learning = 0;

        AppState.words.forEach(w => {
            const record = AppState.records[w.id];
            if (record) {
                learned++;
                if (record.memoryStrength >= 0.8) {
                    mastered++;
                } else {
                    learning++;
                }
            }
        });

        return {
            total: AppState.words.length,
            learned,
            mastered,
            learning,
            unlearned: AppState.words.length - learned
        };
    }
};

// ==================== 艾宾浩斯算法 ====================
const Ebbinghaus = {
    // 计算下次复习时间
    calculateNextReview(record, isCorrect) {
        const settings = AppState.settings;
        let { memoryStrength = 0.5, reviewCount = 0 } = record;

        // 更新记忆强度
        if (isCorrect) {
            memoryStrength = Math.min(1, memoryStrength + 0.1);
            // 计算间隔
            let interval = settings.initialInterval;
            if (reviewCount > 0) {
                interval = Math.pow(2.5, reviewCount);
            }
            interval = Math.min(interval, settings.maxInterval);
            interval = Math.max(interval, 1);
            record.interval = Math.round(interval);
        } else {
            memoryStrength = Math.max(0, memoryStrength - 0.2);
            record.interval = 1;
        }

        // 更新记录
        record.memoryStrength = memoryStrength;
        record.reviewCount = isCorrect ? record.reviewCount + 1 : 0;
        record.lastReviewTime = Date.now();
        record.nextReviewTime = Date.now() + record.interval * 24 * 60 * 60 * 1000;

        // 记录历史
        if (!record.history) record.history = [];
        record.history.push({
            time: Date.now(),
            correct: isCorrect
        });

        // 保留最近30条记录
        if (record.history.length > 30) {
            record.history = record.history.slice(-30);
        }

        return record;
    },

    // 初始化记录
    initRecord(wordId) {
        return {
            wordId,
            reviewCount: 0,
            lastReviewTime: null,
            nextReviewTime: Date.now(),
            memoryStrength: 0,
            interval: 1,
            history: []
        };
    },

    // 记录学习结果
    recordResult(wordId, isCorrect) {
        if (!AppState.records[wordId]) {
            AppState.records[wordId] = this.initRecord(wordId);
        }
        this.calculateNextReview(AppState.records[wordId], isCorrect);
        Storage.saveRecords();
        Storage.updateStats();
    }
};

// ==================== 语音模块 ====================
const Speech = {
    // 播放发音
    speak(word) {
        if (!('speechSynthesis' in window)) {
            console.warn('浏览器不支持语音合成');
            return;
        }

        // 停止当前播放
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(word);
        utterance.lang = AppState.settings.pronunciation === 'uk' ? 'en-GB' : 'en-US';
        utterance.rate = 0.9;
        utterance.pitch = 1;

        window.speechSynthesis.speak(utterance);
    }
};

// ==================== UI模块 ====================
const UI = {
    // 初始化页面
    init() {
        this.bindEvents();
        this.updateDate();
        this.updateStats();
        this.updateProgress();
    },

    // 绑定事件
    bindEvents() {
        // 导航点击
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const page = item.dataset.page;
                this.navigateTo(page);
            });
        });

        // 发音切换
        document.querySelectorAll('.pron-type').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.pron-type').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                AppState.settings.pronunciation = btn.dataset.type;
                Storage.saveSettings();
            });
        });

        // 快速操作按钮
        document.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const action = btn.dataset.action;
                this.handleQuickAction(action);
            });
        });

        // 复习标签页
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.updateReviewList(btn.dataset.tab);
            });
        });

        // 计划设置保存
        document.getElementById('btn-save-plan')?.addEventListener('click', () => {
            this.savePlanSettings();
        });
    },

    // 导航到页面
    navigateTo(page) {
        // 更新导航状态
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.toggle('active', item.dataset.page === page);
        });

        // 显示对应页面
        document.querySelectorAll('.page').forEach(p => {
            p.classList.add('hidden');
        });
        document.getElementById(`page-${page}`)?.classList.remove('hidden');

        // 页面特定初始化
        switch (page) {
            case 'home':
                this.updateStats();
                this.updateProgress();
                break;
            case 'study':
                this.initStudyPage();
                break;
            case 'quiz':
                this.resetQuiz();
                break;
            case 'dictation':
                this.resetDictation();
                break;
            case 'review':
                this.initReviewPage();
                break;
            case 'plan':
                this.initPlanPage();
                break;
        }
    },

    // 更新日期显示
    updateDate() {
        const now = new Date();
        const options = { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' };
        document.getElementById('current-date').textContent = now.toLocaleDateString('zh-CN', options);
    },

    // 更新统计
    updateStats() {
        const todayReview = WordLibrary.getTodayReviewWords().length;
        const newWords = WordLibrary.getTodayNewWords().length;
        const stats = WordLibrary.getMemoryStats();
        const globalStats = Storage.getStats();

        document.getElementById('today-review-count').textContent = todayReview;
        document.getElementById('new-words-count').textContent = newWords;
        document.getElementById('total-learned').textContent = stats.learned;
        document.getElementById('streak-days').textContent = globalStats.currentStreak || 0;
    },

    // 更新进度
    updateProgress() {
        const stats = WordLibrary.getMemoryStats();
        const percent = stats.total > 0 ? Math.round((stats.learned / stats.total) * 100) : 0;

        document.getElementById('progress-percent').textContent = `${percent}%`;
        document.getElementById('main-progress').style.width = `${percent}%`;
        document.getElementById('mastered-count').textContent = stats.mastered;
        document.getElementById('learning-count').textContent = stats.learning;
        document.getElementById('unlearned-count').textContent = stats.unlearned;
    },

    // 处理快速操作
    handleQuickAction(action) {
        switch (action) {
            case 'review-today':
            case 'learn-new':
                this.navigateTo('study');
                break;
            case 'quick-quiz':
                this.navigateTo('quiz');
                break;
            case 'dictation':
                this.navigateTo('dictation');
                break;
        }
    },

    // ========== 学习页面 ==========
    initStudyPage() {
        // 加载分类
        const categoryList = document.getElementById('category-list');
        const categories = [...new Set(AppState.words.map(w => w.category))];

        categoryList.innerHTML = categories.map(cat => `
            <button class="category-tag" data-category="${cat}">${cat}</button>
        `).join('');

        // 绑定分类点击
        categoryList.querySelectorAll('.category-tag').forEach(tag => {
            tag.addEventListener('click', () => {
                categoryList.querySelectorAll('.category-tag').forEach(t => t.classList.remove('active'));
                tag.classList.add('active');
                this.startStudy(tag.dataset.category);
            });
        });

        document.getElementById('study-area').classList.add('hidden');
    },

    startStudy(category) {
        // 获取该分类的未学习单词
        const categoryWords = AppState.words.filter(w => w.category === category);
        const unlearned = categoryWords.filter(w => !AppState.records[w.id]);

        if (unlearned.length === 0) {
            alert('该分类单词已全部学习！');
            return;
        }

        AppState.studyQueue = Utils.shuffleArray(unlearned);
        AppState.currentIndex = 0;

        document.getElementById('study-area').classList.remove('hidden');
        this.showStudyWord();
    },

    showStudyWord() {
        const word = AppState.studyQueue[AppState.currentIndex];
        if (!word) return;

        document.getElementById('study-word').textContent = word.word;
        document.getElementById('study-phonetic').textContent = AppState.settings.pronunciation === 'uk'
            ? word.phonetic_uk : word.phonetic_us;
        document.getElementById('study-definition').textContent = word.definition;
        document.getElementById('study-example').textContent = word.example;

        document.getElementById('study-progress-current').textContent = AppState.currentIndex + 1;
        document.getElementById('study-progress-total').textContent = AppState.studyQueue.length;

        // 绑定播放按钮
        document.getElementById('study-play').onclick = () => Speech.speak(word.word);
    },

    // ========== 抽查页面 ==========
    resetQuiz() {
        document.getElementById('quiz-setup').classList.remove('hidden');
        document.getElementById('quiz-area').classList.add('hidden');
        document.getElementById('quiz-result').classList.add('hidden');
    },

    startQuiz() {
        const count = parseInt(document.getElementById('quiz-count').value);
        const scope = document.getElementById('quiz-scope').value;

        let words = [];
        switch (scope) {
            case 'all':
                words = AppState.words;
                break;
            case 'review':
                words = WordLibrary.getReviewableWords();
                break;
            case 'new':
                words = WordLibrary.getUnlearnedWords();
                break;
        }

        if (words.length === 0) {
            alert('没有可抽查的单词！');
            return;
        }

        AppState.quizWords = Utils.shuffleArray(words).slice(0, Math.min(count, words.length));
        AppState.quizIndex = 0;
        AppState.quizAnswers = [];

        document.getElementById('quiz-setup').classList.add('hidden');
        document.getElementById('quiz-area').classList.remove('hidden');
        document.getElementById('quiz-total').textContent = AppState.quizWords.length;

        this.showQuizWord();
    },

    showQuizWord() {
        const word = AppState.quizWords[AppState.quizIndex];
        if (!word) return;

        document.getElementById('quiz-current').textContent = AppState.quizIndex + 1;
        document.getElementById('quiz-word').textContent = word.word;
        document.getElementById('quiz-phonetic').textContent = AppState.settings.pronunciation === 'uk'
            ? word.phonetic_uk : word.phonetic_us;
        document.getElementById('quiz-definition').textContent = word.definition;
        document.getElementById('quiz-example').textContent = word.example;

        document.getElementById('quiz-meaning').classList.add('hidden');
        document.getElementById('quiz-judge').classList.add('hidden');
        document.getElementById('btn-show-meaning').classList.remove('hidden');

        document.getElementById('quiz-play').onclick = () => Speech.speak(word.word);
    },

    showQuizMeaning() {
        document.getElementById('quiz-meaning').classList.remove('hidden');
        document.getElementById('btn-show-meaning').classList.add('hidden');
        document.getElementById('quiz-judge').classList.remove('hidden');
    },

    answerQuiz(isCorrect) {
        const word = AppState.quizWords[AppState.quizIndex];
        AppState.quizAnswers.push({
            wordId: word.id,
            correct: isCorrect
        });

        // 记录结果
        Ebbinghaus.recordResult(word.id, isCorrect);

        // 下一题或结束
        AppState.quizIndex++;
        if (AppState.quizIndex >= AppState.quizWords.length) {
            this.showQuizResult();
        } else {
            this.showQuizWord();
        }
    },

    showQuizResult() {
        document.getElementById('quiz-area').classList.add('hidden');
        document.getElementById('quiz-result').classList.remove('hidden');

        const correct = AppState.quizAnswers.filter(a => a.correct).length;
        const total = AppState.quizAnswers.length;

        document.getElementById('result-score').textContent = correct;
        document.getElementById('result-total').textContent = total;
        document.getElementById('result-correct').textContent = correct;
        document.getElementById('result-wrong').textContent = total - correct;

        this.updateStats();
        this.updateProgress();
    },

    // ========== 听写页面 ==========
    resetDictation() {
        document.getElementById('dictation-setup').classList.remove('hidden');
        document.getElementById('dictation-area').classList.add('hidden');
        document.getElementById('dictation-result').classList.add('hidden');
    },

    startDictation() {
        const count = parseInt(document.getElementById('dictation-count').value);

        // 随机选择需要复习或未学习的单词
        const allWords = [...WordLibrary.getReviewableWords(), ...WordLibrary.getUnlearnedWords()];
        const uniqueWords = [...new Map(allWords.map(w => [w.id, w])).values()];

        if (uniqueWords.length === 0) {
            alert('没有可听写的单词！');
            return;
        }

        AppState.dictationWords = Utils.shuffleArray(uniqueWords).slice(0, Math.min(count, uniqueWords.length));
        AppState.dictationIndex = 0;
        AppState.dictationAnswers = [];

        document.getElementById('dictation-setup').classList.add('hidden');
        document.getElementById('dictation-area').classList.remove('hidden');
        document.getElementById('dictation-total').textContent = AppState.dictationWords.length;

        this.showDictationWord();
    },

    showDictationWord() {
        const word = AppState.dictationWords[AppState.dictationIndex];
        if (!word) return;

        document.getElementById('dictation-current').textContent = AppState.dictationIndex + 1;
        document.getElementById('dictation-answer').value = '';
        document.getElementById('dictation-feedback').classList.add('hidden');
        document.getElementById('btn-skip').classList.remove('hidden');
        document.getElementById('btn-next').classList.add('hidden');

        document.getElementById('dictation-play-btn').onclick = () => {
            const repeat = parseInt(document.getElementById('dictation-repeat').value);
            this.playWordMultiple(word.word, repeat);
        };

        // 自动播放
        this.playWordMultiple(word.word, parseInt(document.getElementById('dictation-repeat').value));
    },

    playWordMultiple(word, times) {
        let count = 0;
        const play = () => {
            if (count < times) {
                Speech.speak(word);
                count++;
                setTimeout(play, 1500);
            }
        };
        play();
    },

    submitDictation() {
        const word = AppState.dictationWords[AppState.dictationIndex];
        const answer = document.getElementById('dictation-answer').value.trim().toLowerCase();
        const isCorrect = answer === word.word.toLowerCase();

        // 显示反馈
        const feedback = document.getElementById('dictation-feedback');
        feedback.classList.remove('hidden', 'correct', 'wrong');
        feedback.classList.add(isCorrect ? 'correct' : 'wrong');

        document.getElementById('feedback-word').textContent = word.word;
        document.getElementById('feedback-status').textContent = isCorrect ? '正确！' : `错误，正确答案是: ${word.word}`;

        // 记录结果
        AppState.dictationAnswers.push({
            wordId: word.id,
            correct: isCorrect
        });
        Ebbinghaus.recordResult(word.id, isCorrect);

        // 显示下一步按钮
        document.getElementById('btn-skip').classList.add('hidden');
        document.getElementById('btn-next').classList.remove('hidden');

        document.getElementById('btn-next').onclick = () => {
            AppState.dictationIndex++;
            if (AppState.dictationIndex >= AppState.dictationWords.length) {
                this.showDictationResult();
            } else {
                this.showDictationWord();
            }
        };
    },

    skipDictation() {
        const word = AppState.dictationWords[AppState.dictationIndex];
        AppState.dictationAnswers.push({
            wordId: word.id,
            correct: false,
            skipped: true
        });

        AppState.dictationIndex++;
        if (AppState.dictationIndex >= AppState.dictationWords.length) {
            this.showDictationResult();
        } else {
            this.showDictationWord();
        }
    },

    showDictationResult() {
        document.getElementById('dictation-area').classList.add('hidden');
        document.getElementById('dictation-result').classList.remove('hidden');

        const correct = AppState.dictationAnswers.filter(a => a.correct).length;
        const total = AppState.dictationAnswers.length;

        document.getElementById('dictation-score').textContent = correct;
        document.getElementById('dictation-total-score').textContent = total;
        document.getElementById('dictation-correct').textContent = correct;
        document.getElementById('dictation-wrong').textContent = total - correct;

        this.updateStats();
        this.updateProgress();
    },

    // ========== 复习页面 ==========
    initReviewPage() {
        this.updateReviewSummary();
        this.updateReviewList('today');
    },

    updateReviewSummary() {
        const today = WordLibrary.getTodayReviewWords().length;
        const tomorrow = WordLibrary.getTomorrowReviewWords().length;
        const week = WordLibrary.getWeekReviewWords().length;

        document.getElementById('review-today-count').textContent = today;
        document.getElementById('review-tomorrow-count').textContent = tomorrow;
        document.getElementById('review-week-count').textContent = week;
    },

    updateReviewList(tab) {
        let words = [];
        switch (tab) {
            case 'today':
                words = WordLibrary.getTodayReviewWords();
                break;
            case 'tomorrow':
                words = WordLibrary.getTomorrowReviewWords();
                break;
            case 'week':
                words = WordLibrary.getWeekReviewWords();
                break;
        }

        const list = document.getElementById('review-list');
        const empty = document.getElementById('review-empty');

        if (words.length === 0) {
            list.innerHTML = '<div class="review-empty"><p>暂无待复习单词</p></div>';
            return;
        }

        list.innerHTML = words.slice(0, 20).map(w => `
            <div class="review-item">
                <div>
                    <div class="review-item-word">${w.word}</div>
                    <div class="review-item-definition">${w.definition}</div>
                </div>
            </div>
        `).join('');

        // 绑定开始复习按钮
        document.getElementById('btn-start-review').onclick = () => {
            if (tab === 'today' && words.length > 0) {
                this.navigateTo('quiz');
                document.getElementById('quiz-scope').value = 'review';
                document.getElementById('quiz-count').value = Math.min(10, words.length);
            }
        };
    },

    // ========== 学习计划页面 ==========
    initPlanPage() {
        document.getElementById('daily-new-words').value = AppState.settings.dailyNewWords;
        document.getElementById('daily-review-limit').value = AppState.settings.dailyReviewLimit;
        document.getElementById('initial-interval').value = AppState.settings.initialInterval;
        document.getElementById('max-interval').value = AppState.settings.maxInterval;

        const stats = Storage.getStats();
        document.getElementById('total-study-days').textContent = stats.totalStudyDays || 0;
        document.getElementById('max-streak').textContent = stats.maxStreak || 0;

        const avg = stats.totalStudyDays > 0
            ? Math.round(AppState.words.length / stats.totalStudyDays)
            : 0;
        document.getElementById('avg-daily').textContent = avg;
    },

    savePlanSettings() {
        AppState.settings.dailyNewWords = parseInt(document.getElementById('daily-new-words').value);
        AppState.settings.dailyReviewLimit = parseInt(document.getElementById('daily-review-limit').value);
        AppState.settings.initialInterval = parseInt(document.getElementById('initial-interval').value);
        AppState.settings.maxInterval = parseInt(document.getElementById('max-interval').value);

        Storage.saveSettings();
        alert('设置已保存！');
    }
};

// ==================== 事件绑定 ====================
document.addEventListener('DOMContentLoaded', async () => {
    // 初始化存储
    Storage.init();
    Storage.loadRecords();
    Storage.loadSettings();

    // 加载词库
    const loaded = await WordLibrary.load();
    if (!loaded) {
        alert('加载词库失败，请刷新页面重试');
        return;
    }

    // 初始化UI
    UI.init();

    // 绑定抽查开始按钮
    document.getElementById('quiz-start')?.addEventListener('click', () => UI.startQuiz());
    document.getElementById('btn-show-meaning')?.addEventListener('click', () => UI.showQuizMeaning());
    document.getElementById('btn-correct')?.addEventListener('click', () => UI.answerQuiz(true));
    document.getElementById('btn-wrong')?.addEventListener('click', () => UI.answerQuiz(false));
    document.getElementById('btn-retry')?.addEventListener('click', () => UI.resetQuiz());
    document.getElementById('btn-back-home')?.addEventListener('click', () => UI.navigateTo('home'));

    // 绑定听写按钮
    document.getElementById('dictation-start')?.addEventListener('click', () => UI.startDictation());
    document.getElementById('dictation-submit')?.addEventListener('click', () => UI.submitDictation());
    document.getElementById('btn-skip')?.addEventListener('click', () => UI.skipDictation());
    document.getElementById('btn-dictation-retry')?.addEventListener('click', () => UI.resetDictation());
    document.getElementById('btn-dictation-home')?.addEventListener('click', () => UI.navigateTo('home'));

    // 绑定学习按钮
    document.getElementById('btn-know')?.addEventListener('click', () => {
        const word = AppState.studyQueue[AppState.currentIndex];
        Ebbinghaus.recordResult(word.id, true);
        AppState.currentIndex++;
        if (AppState.currentIndex >= AppState.studyQueue.length) {
            alert('学习完成！');
            UI.navigateTo('home');
        } else {
            UI.showStudyWord();
            UI.updateStats();
            UI.updateProgress();
        }
    });

    document.getElementById('btn-unknown')?.addEventListener('click', () => {
        const word = AppState.studyQueue[AppState.currentIndex];
        Ebbinghaus.recordResult(word.id, false);
        AppState.currentIndex++;
        if (AppState.currentIndex >= AppState.studyQueue.length) {
            alert('学习完成！');
            UI.navigateTo('home');
        } else {
            UI.showStudyWord();
            UI.updateStats();
            UI.updateProgress();
        }
    });

    // 回车提交听写
    document.getElementById('dictation-answer')?.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            UI.submitDictation();
        }
    });
});
