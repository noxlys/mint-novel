package com.pageturn.reader.feature.reader

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pageturn.reader.app.AppGraph
import com.pageturn.reader.core.prefs.ReaderSettings
import com.pageturn.reader.core.prefs.ReaderSettingsController
import com.pageturn.reader.core.query.QueryCache
import com.pageturn.reader.core.query.QueryState
import com.pageturn.reader.data.ReaderApi
import com.pageturn.reader.data.WordsApi
import kotlinx.coroutines.CoroutineScope
import com.pageturn.reader.data.model.ArticleDetail
import com.pageturn.reader.data.model.ArticleSentence
import com.pageturn.reader.data.model.ArticleWord
import com.pageturn.reader.data.model.KnowledgeCard
import com.pageturn.reader.data.model.NoteItem
import com.pageturn.reader.data.model.WordDictResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

sealed interface ReaderSheet {
    data class Word(
        val word: String,
        val sentenceId: Long,
        val sentence: String,
        val sentenceTranslate: String,
    ) : ReaderSheet

    data object Settings : ReaderSheet

    data class Notes(val sentenceId: Long? = null, val sentenceText: String? = null) : ReaderSheet

    data object Toc : ReaderSheet

    data object Quiz : ReaderSheet
}

@OptIn(ExperimentalCoroutinesApi::class)
class ReaderViewModel internal constructor(
    private val cache: QueryCache,
    private val readerApi: ReaderApi,
    private val wordsApi: WordsApi,
    private val settingsStore: ReaderSettingsController,
    private val mutationScope: CoroutineScope,
    private val articleId: Long,
    private val bookId: Long,
) : ViewModel() {
    constructor(graph: AppGraph, articleId: Long, bookId: Long) : this(
        graph.queryCache,
        graph.readerApi,
        graph.wordsApi,
        graph.readerSettingsStore,
        graph.mutationScope,
        articleId,
        bookId,
    )

    val settings: StateFlow<ReaderSettings> = settingsStore.settings

    val articleState: StateFlow<QueryState<ArticleDetail?>> =
        if (articleId > 0) {
            cache.observe(listOf("article", articleId)) { readerApi.getArticleData(articleId, bookId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            MutableStateFlow<QueryState<ArticleDetail?>>(QueryState.Success(null)).asStateFlow()
        }

    val notesState: StateFlow<QueryState<List<NoteItem>>> =
        if (articleId > 0) {
            cache.observe(listOf("notes", articleId)) { readerApi.getNotes(articleId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            MutableStateFlow<QueryState<List<NoteItem>>>(QueryState.Success(emptyList())).asStateFlow()
        }

    val cardsState: StateFlow<QueryState<List<KnowledgeCard>>> =
        if (articleId > 0) {
            cache.observe(listOf("cards", articleId)) { readerApi.getKnowledgeCards(articleId) }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)
        } else {
            MutableStateFlow<QueryState<List<KnowledgeCard>>>(QueryState.Success(emptyList())).asStateFlow()
        }

    private val _sheet = MutableStateFlow<ReaderSheet?>(null)
    val sheet: StateFlow<ReaderSheet?> = _sheet.asStateFlow()

    val wordState: StateFlow<QueryState<WordDictResult>> = _sheet
        .flatMapLatest { current ->
            if (current is ReaderSheet.Word) {
                cache.observe(listOf("word", current.word.lowercase()), staleTimeMs = 5 * 60_000L) {
                    readerApi.queryWordDict(current.word)
                }
            } else {
                flowOf(QueryState.Loading)
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), QueryState.Loading)

    private val _expandedSentences = MutableStateFlow<Set<Long>>(emptySet())
    val expandedSentences: StateFlow<Set<Long>> = _expandedSentences.asStateFlow()

    private val _addedWords = MutableStateFlow<Set<String>>(emptySet())
    val addedWords: StateFlow<Set<String>> = _addedWords.asStateFlow()

    private val _justDone = MutableStateFlow(false)
    val justDone: StateFlow<Boolean> = _justDone.asStateFlow()

    private val _addWordPending = MutableStateFlow(false)
    val addWordPending: StateFlow<Boolean> = _addWordPending.asStateFlow()

    private val _markDonePending = MutableStateFlow(false)
    val markDonePending: StateFlow<Boolean> = _markDonePending.asStateFlow()

    private val _saveNotePending = MutableStateFlow(false)
    val saveNotePending: StateFlow<Boolean> = _saveNotePending.asStateFlow()

    private val _submitAnswerPending = MutableStateFlow(false)
    val submitAnswerPending: StateFlow<Boolean> = _submitAnswerPending.asStateFlow()

    private val _noteClearTick = MutableStateFlow(0)
    val noteClearTick: StateFlow<Int> = _noteClearTick.asStateFlow()

    private val _quizAnswers = MutableStateFlow<Map<Long, Int>>(emptyMap())
    val quizAnswers: StateFlow<Map<Long, Int>> = _quizAnswers.asStateFlow()

    private val _quizSubmitted = MutableStateFlow(false)
    val quizSubmitted: StateFlow<Boolean> = _quizSubmitted.asStateFlow()

    private val _toast = MutableStateFlow("")
    val toast: StateFlow<String> = _toast.asStateFlow()
    private var toastJob: Job? = null

    fun showToast(text: String) {
        _toast.value = text
        toastJob?.cancel()
        toastJob = viewModelScope.launch {
            delay(2200)
            _toast.value = ""
        }
    }

    fun setFontSize(size: Int) = settingsStore.setFontSize(size)
    fun stepFontSize(delta: Int) = settingsStore.adjustFontSize(delta)
    fun toggleDarkMode() = settingsStore.toggleDarkMode()
    fun toggleTranslation() = settingsStore.toggleTranslation()

    fun toggleSentence(sentenceId: Long) {
        val current = _expandedSentences.value
        _expandedSentences.value = if (sentenceId in current) current - sentenceId else current + sentenceId
    }

    fun openWord(word: ArticleWord, sentence: ArticleSentence) {
        // Count taps independently of the five-minute dictionary cache.
        if (articleId > 0 && word.text.isNotBlank()) mutationScope.launch {
            try {
                readerApi.recordLookup(articleId, word.text)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // A failed statistics request must not hide the definition.
            }
        }
        _sheet.value = ReaderSheet.Word(
            word = word.text,
            sentenceId = sentence.id,
            sentence = sentence.text,
            sentenceTranslate = sentence.translate,
        )
    }

    fun openSettings() {
        _sheet.value = ReaderSheet.Settings
    }

    fun openNotes(sentenceId: Long? = null, sentenceText: String? = null) {
        _sheet.value = ReaderSheet.Notes(sentenceId, sentenceText)
    }

    fun openToc() {
        _sheet.value = ReaderSheet.Toc
    }

    fun openQuiz() {
        val state = articleState.value
        val article = (state as? QueryState.Success)?.data ?: (state as? QueryState.Error)?.data
        _quizAnswers.value = article?.savedAnswers.orEmpty()
        _quizSubmitted.value = false
        _sheet.value = ReaderSheet.Quiz
    }

    fun closeSheet() {
        _sheet.value = null
    }

    /** 离开阅读页时重置页面内局部状态（对应 React 重新挂载 ReaderPage）。 */
    fun resetTransientState() {
        _sheet.value = null
        _expandedSentences.value = emptySet()
        _addedWords.value = emptySet()
        _justDone.value = false
        _quizAnswers.value = emptyMap()
        _quizSubmitted.value = false
    }

    fun retryArticle() = cache.invalidate(listOf("article", articleId))
    fun retryNotes() = cache.invalidate(listOf("notes", articleId))
    fun retryCards() = cache.invalidate(listOf("cards", articleId))

    fun retryWord() {
        val current = _sheet.value as? ReaderSheet.Word ?: return
        cache.invalidate(listOf("word", current.word.lowercase()))
    }

    fun addWord(dict: WordDictResult) {
        val current = _sheet.value as? ReaderSheet.Word ?: return
        if (_addWordPending.value) return
        mutationScope.launch {
            _addWordPending.value = true
            try {
                val word = dict.word.ifEmpty { current.word }
                wordsApi.addStarWord(
                    word = word,
                    phonetic = dict.phonetic,
                    means = dict.means,
                    sentence = current.sentence,
                    translate = current.sentenceTranslate,
                    articleId = articleId,
                )
                _addedWords.value = _addedWords.value + word.lowercase()
                showToast("已加入单词本")
                cache.invalidate(listOf("article", articleId))
                cache.invalidate(listOf("words"))
                cache.invalidate(listOf("user", "stat"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("加入单词本失败，请重试")
            } finally {
                _addWordPending.value = false
            }
        }
    }

    fun saveNote(content: String) {
        val trimmed = content.trim()
        if (trimmed.isEmpty() || _saveNotePending.value) return
        val sheet = _sheet.value
        val sentenceId = (sheet as? ReaderSheet.Notes)?.sentenceId?.toString()
        mutationScope.launch {
            _saveNotePending.value = true
            try {
                readerApi.addNote(articleId, sentenceId, trimmed)
                _noteClearTick.value = _noteClearTick.value + 1
                showToast("笔记已保存")
                cache.invalidate(listOf("notes"))
                cache.invalidate(listOf("user", "stat"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("保存笔记失败，请重试")
            } finally {
                _saveNotePending.value = false
            }
        }
    }

    fun deleteNote(id: Long) {
        mutationScope.launch {
            try {
                readerApi.delNote(id)
                showToast("笔记已删除")
                cache.invalidate(listOf("notes"))
                cache.invalidate(listOf("user", "stat"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("删除笔记失败")
            }
        }
    }

    fun markDone() {
        if (_markDonePending.value) return
        mutationScope.launch {
            _markDonePending.value = true
            try {
                readerApi.submitArticleDone(articleId)
                _justDone.value = true
                showToast("已完成阅读")
                cache.invalidate(listOf("article", articleId))
                cache.invalidate(listOf("shelf"))
                cache.invalidate(listOf("read"))
                cache.invalidate(listOf("book", "detail"))
                cache.invalidate(listOf("user"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("提交失败，请重试")
            } finally {
                _markDonePending.value = false
            }
        }
    }

    fun selectAnswer(problemId: Long, optionIndex: Int) {
        if (_quizSubmitted.value) return
        _quizAnswers.value = _quizAnswers.value + (problemId to optionIndex)
    }

    fun submitQuiz(answers: List<Pair<Long, Int>>) {
        if (_submitAnswerPending.value) return
        mutationScope.launch {
            _submitAnswerPending.value = true
            try {
                readerApi.submitArticleAnswer(articleId, answers)
                _quizSubmitted.value = true
                cache.invalidate(listOf("article", articleId))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                showToast("提交失败，请重试")
            } finally {
                _submitAnswerPending.value = false
            }
        }
    }

    fun reportReadingTime(seconds: Long) {
        if (articleId <= 0 || seconds < 3) return
        mutationScope.launch {
            try {
                readerApi.updateReadingTime(articleId, seconds)
                cache.invalidate(listOf("read", "books"))
                cache.invalidate(listOf("user", "stat"))
                cache.invalidate(listOf("user", "stat-week"))
                cache.invalidate(listOf("user", "stat-total"))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // A lost response may already have added the time. Never retry a delta blindly.
            }
        }
    }
}
