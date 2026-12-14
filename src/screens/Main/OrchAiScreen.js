import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { sendOrchAiMessage } from '../../services/supabase/orchAiService';
import * as chatService from '../../services/firebase/orchAiChatService';
import { showAlert } from '../../utils/showAlert';
import { formatRelativeTime, toDate } from '../../utils/adminStats';
import { RADIUS, SPACING, TYPOGRAPHY } from '../../utils/theme';

const GREETING = {
  id: 'greeting',
  role: 'model',
  text: "Hi! I'm OrchAi. I can explain your Waling-waling's diagnosis, symptoms, and care steps. What would you like to know?",
};

// Ready-to-send prompts shown above the input box.
const SUGGESTED_QUESTIONS = [
  'How do I care for a Waling-waling orchid?',
  'What causes Black Rot and how do I treat it?',
  'How do I treat Bacterial Soft Rot?',
  'What are the signs of Anthracnose?',
  'How do I prevent Sunburn on my Waling-waling?',
  'What does Leaf Spot look like and how do I treat it?',
  'How is Bacterial Brown Spot different from Leaf Spot?',
  'How often should I water a Waling-waling?',
  'How much light does a Waling-waling need?',
  'What fertilizer is best for Waling-waling?',
  'How do I help my orchid recover after a disease?',
];

const MAX_INPUT_LENGTH = 1000;

function BotAvatar({ colors }) {
  return (
    <View style={[styles.avatar, { backgroundColor: `${colors.primary}26` }]}>
      <MaterialCommunityIcons name="robot-outline" size={16} color={colors.primary} />
    </View>
  );
}

function MessageBubble({ message, colors }) {
  if (message.isNotice) {
    return <Text style={[styles.notice, { color: colors.textSecondary }]}>{message.text}</Text>;
  }

  if (message.role === 'user') {
    return (
      <View style={[styles.row, styles.rowUser]}>
        <View style={[styles.bubble, styles.bubbleUser, { backgroundColor: colors.primary }]}>
          <Text style={[styles.bubbleText, { color: colors.textInverse }]}>{message.text}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <BotAvatar colors={colors} />
      <View
        style={[
          styles.bubble,
          styles.bubbleBot,
          {
            backgroundColor: colors.surface,
            borderColor: message.isError ? colors.error : colors.border,
          },
        ]}
      >
        <Text style={[styles.bubbleText, { color: message.isError ? colors.error : colors.textPrimary }]}>
          {message.text}
        </Text>
      </View>
    </View>
  );
}

function TypingBubble({ colors }) {
  return (
    <View style={styles.row}>
      <BotAvatar colors={colors} />
      <View style={[styles.bubble, styles.bubbleBot, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    </View>
  );
}

// Left sidebar (opened from the ☰ button, like Claude's): New chat at the
// top, then every saved conversation, newest first. Tap a chat to continue
// it, or the trash icon to delete it.
const SIDEBAR_WIDTH = Math.min(320, Math.round(Dimensions.get('window').width * 0.82));
// The native driver isn't available on web; there the JS driver is used.
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

function ChatSidebar({ visible, chats, loading, error, activeChatId, colors, onClose, onOpen, onDelete, onNewChat }) {
  // Stays mounted while the slide-out animation plays, then unmounts.
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(progress, { toValue: 1, duration: 220, useNativeDriver: USE_NATIVE_DRIVER }).start();
    } else if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: 180, useNativeDriver: USE_NATIVE_DRIVER }).start(
        ({ finished }) => finished && setMounted(false),
      );
    }
  }, [visible]);

  if (!mounted) return null;

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-SIDEBAR_WIDTH, 0] });
  const now = new Date();

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.sidebarRoot}>
        <Animated.View style={[styles.sidebarBackdrop, { opacity: progress }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close sidebar" />
        </Animated.View>

        <Animated.View
          style={[styles.sidebar, { width: SIDEBAR_WIDTH, backgroundColor: colors.surface, transform: [{ translateX }] }]}
        >
          <SafeAreaView edges={['top', 'bottom']} style={styles.flex}>
            <View style={styles.sidebarHeader}>
              <Text style={[styles.sidebarTitle, { color: colors.textPrimary }]}>OrchAi</Text>
              <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Close sidebar">
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.newChatButton, { backgroundColor: colors.primary }]}
              onPress={onNewChat}
              activeOpacity={0.85}
            >
              <Ionicons name="create-outline" size={18} color={colors.textInverse} />
              <Text style={[styles.newChatText, { color: colors.textInverse }]}>New chat</Text>
            </TouchableOpacity>

            <Text style={[styles.sidebarSection, { color: colors.textSecondary }]}>RECENTS</Text>

            {loading ? (
              <ActivityIndicator color={colors.primary} style={styles.sidebarSpinner} />
            ) : error ? (
              <Text style={[styles.sidebarEmpty, { color: colors.textSecondary }]}>
                Couldn't load your chats ({error.code || error.message}). Check your connection and try again.
              </Text>
            ) : chats.length === 0 ? (
              <View style={styles.sidebarEmptyWrap}>
                <Ionicons name="chatbubbles-outline" size={32} color={colors.textSecondary} />
                <Text style={[styles.sidebarEmpty, { color: colors.textSecondary }]}>
                  No saved chats yet. Your conversations with OrchAi will appear here.
                </Text>
              </View>
            ) : (
              <FlatList
                data={chats}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.chatList}
                renderItem={({ item }) => {
                  const active = item.id === activeChatId;
                  const updated = toDate(item.updatedAt);
                  return (
                    <TouchableOpacity
                      style={[styles.chatRow, active && { backgroundColor: `${colors.primary}1A` }]}
                      onPress={() => onOpen(item)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.chatRowText}>
                        <Text
                          style={[styles.chatTitle, { color: active ? colors.primary : colors.textPrimary }]}
                          numberOfLines={1}
                        >
                          {item.title || 'Untitled chat'}
                        </Text>
                        <Text style={[styles.chatMeta, { color: colors.textSecondary }]}>
                          {updated ? formatRelativeTime(updated, now) : 'Just now'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => onDelete(item)}
                        hitSlop={10}
                        style={styles.chatDelete}
                        accessibilityLabel="Delete chat"
                      >
                        <Ionicons name="trash-outline" size={17} color={colors.textSecondary} />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

export default function OrchAiScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const route = useRoute();
  const navigation = useNavigation();
  const [messages, setMessages] = useState([GREETING]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  // This account's daily allowance, as reported by the server with each reply.
  const [usage, setUsage] = useState({ remaining: null, limit: null });
  const listRef = useRef(null);
  const inputRef = useRef(null);
  // The in-flight request, so Stop and Delete can cancel it.
  const abortRef = useRef(null);

  // ---- Saved conversations ----------------------------------------------
  // chatId is null for a new chat that hasn't been saved yet; it is created
  // in Firestore after the first message. chatIdRef mirrors it for async
  // code, and saveChainRef runs saves one at a time so the first two saves
  // of a new chat can't both create a document.
  const [chatId, setChatId] = useState(null);
  const chatIdRef = useRef(null);
  const saveChainRef = useRef(Promise.resolve());
  const [chats, setChats] = useState([]);
  const [chatsLoading, setChatsLoading] = useState(true);
  const [chatsError, setChatsError] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!user) {
      setChats([]);
      setChatsLoading(false);
      return undefined;
    }
    setChatsLoading(true);
    return chatService.subscribeToChats(
      user.uid,
      (list) => {
        setChats(list);
        setChatsError(null);
        setChatsLoading(false);
      },
      (err) => {
        setChatsError(err);
        setChatsLoading(false);
      },
    );
  }, [user]);

  const switchToChat = (id) => {
    chatIdRef.current = id;
    setChatId(id);
  };

  // Saves the conversation (creating it on first save). Failures are only
  // logged: a lost save shouldn't interrupt the chat itself.
  const persist = (list) => {
    if (!user || !list.some((m) => m.role === 'user' && !m.isNotice)) return;
    const targetId = chatIdRef.current;
    saveChainRef.current = saveChainRef.current
      .then(async () => {
        // The user switched chats since this save was queued: drop it.
        if (chatIdRef.current !== targetId && targetId !== null) return;
        if (chatIdRef.current) {
          await chatService.saveChatMessages(chatIdRef.current, list);
        } else if (targetId === null && chatIdRef.current === null) {
          const id = await chatService.createChat(user.uid, list);
          switchToChat(id);
        }
      })
      .catch((error) => {
        console.warn('[OrchAiScreen] could not save chat', { code: error?.code, message: error?.message });
      });
  };

  // Arriving from a scan result's OrchAi button (route.params.scanTopic).
  //   autoSend + newChat (what ScanScreen sends after the user answers Yes
  //   to "Ask AI about your orchid?"): starts a brand-new conversation and
  //   sends the question straight away.
  //   Otherwise: adds a topic note to the open chat and only fills the
  //   question into the input box.
  // The param is cleared right after, so switching tabs later doesn't
  // re-apply it; `nonce` lets the same result be asked again.
  const scanTopic = route.params?.scanTopic;
  useEffect(() => {
    if (!scanTopic) return undefined;
    navigation.setParams({ scanTopic: undefined });

    const topicNote = {
      id: `t-${scanTopic.nonce}`,
      role: 'model',
      text: `Topic: your scan result — ${scanTopic.conditionName} (${scanTopic.confidencePct}% confidence).`,
      isNotice: true,
    };
    const question = scanTopic.question.slice(0, MAX_INPUT_LENGTH);

    if (scanTopic.autoSend) {
      const base = scanTopic.newChat ? [GREETING, topicNote] : [...messages, topicNote];
      if (scanTopic.newChat) {
        cancelPending();
        switchToChat(null); // the first save creates a new saved chat
        setSidebarOpen(false);
      }
      setInput('');
      send(question, { base, force: true });
      return undefined;
    }

    setMessages((prev) => [
      ...prev,
      { ...topicNote, text: `${topicNote.text} Edit the question below if you like, then send it.` },
    ]);
    setInput(question);
    // Give the tab a moment to appear before focusing, or the keyboard
    // may not open.
    const timer = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(timer);
  }, [scanTopic?.nonce]);

  // `base` replaces the current messages as the start of the conversation
  // (used when a new chat is opened and sent in the same step, before the
  // state update has landed). `force` skips the "already sending" guard for
  // that case, since cancelPending() has just stopped the old request.
  const send = async (rawText, { base, force = false } = {}) => {
    const text = rawText.trim();
    if (!text || (sending && !force)) return;

    const userMessage = { id: `u-${Date.now()}`, role: 'user', text };
    const withUser = [...(base || messages), userMessage];
    // Error and notice bubbles are UI-only, so they're left out of the history sent to Gemini.
    const history = withUser.filter((m) => !m.isError && !m.isNotice);
    setMessages(withUser);
    setInput('');
    setSending(true);
    persist(withUser);

    const controller = new AbortController();
    abortRef.current = controller;
    const sentFromChat = chatIdRef.current;

    try {
      const { reply, remaining, limit } = await sendOrchAiMessage(history, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (remaining !== null) setUsage({ remaining, limit });
      const withReply = [...withUser, { id: `m-${Date.now()}`, role: 'model', text: reply }];
      setMessages(withReply);
      // Only save if the user is still in the chat this question belongs to.
      if (chatIdRef.current === sentFromChat || sentFromChat === null) persist(withReply);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.remaining != null) setUsage({ remaining: error.remaining, limit: error.limit });
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'model', text: error.message, isError: true },
      ]);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSending(false);
      }
    }
  };

  const cancelPending = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
  };

  const stop = () => {
    cancelPending();
    setMessages((prev) => [...prev, { id: `n-${Date.now()}`, role: 'model', text: 'Response stopped.', isNotice: true }]);
  };

  // Clears the screen to an empty, unsaved chat.
  const startNewChat = () => {
    cancelPending();
    switchToChat(null);
    setMessages([GREETING]);
    setInput('');
    setSidebarOpen(false);
  };

  const openChat = (chat) => {
    cancelPending();
    switchToChat(chat.id);
    setMessages([GREETING, ...(chat.messages || [])]);
    setInput('');
    setSidebarOpen(false);
  };

  const deleteSavedChat = (chat) => {
    showAlert('Delete this chat?', `"${chat.title || 'Untitled chat'}" will be removed. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await chatService.deleteChat(chat.id);
            if (chatIdRef.current === chat.id) startNewChat();
          } catch (error) {
            showAlert('Could not delete chat', error?.message || 'Please try again.');
          }
        },
      },
    ]);
  };

  const canSend = input.trim().length > 0 && !sending;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => setSidebarOpen(true)}
            hitSlop={8}
            accessibilityLabel="Open chats sidebar"
          >
            <Ionicons name="menu" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>OrchAi</Text>
              <Text style={[styles.titleTag, { color: colors.textPrimary }]}>AI Assistant Care Bot</Text>
            </View>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Ask about Waling-waling symptoms, care, and treatment
            </Text>
          </View>
        </View>

        <ChatSidebar
          visible={sidebarOpen}
          chats={chats}
          loading={chatsLoading}
          error={chatsError}
          activeChatId={chatId}
          colors={colors}
          onClose={() => setSidebarOpen(false)}
          onOpen={openChat}
          onDelete={deleteSavedChat}
          onNewChat={startNewChat}
        />

        <FlatList
          ref={listRef}
          style={styles.flex}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <MessageBubble message={item} colors={colors} />}
          ListFooterComponent={sending ? <TypingBubble colors={colors} /> : null}
          contentContainerStyle={styles.messages}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled"
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.suggestions}
          contentContainerStyle={styles.suggestionsContent}
        >
          {SUGGESTED_QUESTIONS.map((question) => (
            <TouchableOpacity
              key={question}
              style={[
                styles.chip,
                { borderColor: colors.primary, backgroundColor: colors.surface, opacity: sending ? 0.5 : 1 },
              ]}
              onPress={() => send(question)}
              disabled={sending}
              activeOpacity={0.7}
            >
              <Text style={[styles.chipText, { color: colors.primary }]}>{question}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.inputWrap}>
          <View style={[styles.inputBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <TextInput
              ref={inputRef}
              style={[styles.input, { color: colors.textPrimary }]}
              placeholder="Ask about your orchid's health..."
              placeholderTextColor={colors.textSecondary}
              value={input}
              onChangeText={setInput}
              maxLength={MAX_INPUT_LENGTH}
              multiline
            />
            {sending ? (
              <TouchableOpacity
                style={[styles.sendButton, { backgroundColor: colors.primary }]}
                onPress={stop}
                accessibilityLabel="Stop response"
              >
                <Ionicons name="stop" size={16} color={colors.textInverse} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.sendButton, { backgroundColor: colors.primary, opacity: canSend ? 1 : 0.5 }]}
                onPress={() => send(input)}
                disabled={!canSend}
                accessibilityLabel="Send message"
              >
                <Ionicons name="paper-plane-outline" size={18} color={colors.textInverse} />
              </TouchableOpacity>
            )}
          </View>
          {usage.remaining !== null && (
            <Text
              style={[
                styles.usage,
                { color: usage.remaining === 0 ? colors.warning : colors.textSecondary },
              ]}
            >
              {usage.remaining === 0
                ? 'Daily message limit reached. It resets at midnight.'
                : `${usage.remaining} of ${usage.limit} messages left today`}
            </Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { flex: 1 },
  headerButton: { padding: SPACING.xs, marginTop: 2, marginRight: SPACING.sm },
  notice: { ...TYPOGRAPHY.caption, textAlign: 'center', fontStyle: 'italic' },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h1 },
  titleTag: { ...TYPOGRAPHY.body, fontWeight: '700' },
  subtitle: { ...TYPOGRAPHY.caption, marginTop: 2 },

  messages: { padding: SPACING.md, gap: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.sm },
  rowUser: { justifyContent: 'flex-end' },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: '75%',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
  },
  bubbleBot: { borderWidth: 1 },
  bubbleUser: { borderBottomRightRadius: 4 },
  bubbleText: { ...TYPOGRAPHY.body, lineHeight: 21 },

  suggestions: { flexGrow: 0 },
  suggestionsContent: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, gap: SPACING.sm },
  chip: {
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
  },
  chipText: { ...TYPOGRAPHY.caption, fontWeight: '600' },

  inputWrap: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm },
  usage: { ...TYPOGRAPHY.caption, fontSize: 12, textAlign: 'center', marginTop: SPACING.xs },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs + 2,
    paddingVertical: SPACING.xs + 2,
  },
  input: {
    flex: 1,
    ...TYPOGRAPHY.body,
    maxHeight: 100,
    paddingVertical: SPACING.xs,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: SPACING.sm,
  },

  // Chats sidebar
  sidebarRoot: { flex: 1, flexDirection: 'row' },
  sidebarBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  sidebar: {
    height: '100%',
    paddingHorizontal: SPACING.md,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 2, height: 0 },
    elevation: 8,
  },
  sidebarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.md,
    marginBottom: SPACING.md,
  },
  sidebarTitle: { ...TYPOGRAPHY.h2 },
  newChatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    borderRadius: RADIUS.pill,
    paddingVertical: SPACING.sm + 2,
    marginBottom: SPACING.lg,
  },
  newChatText: { ...TYPOGRAPHY.body, fontWeight: '700' },
  sidebarSection: { ...TYPOGRAPHY.caption, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, marginBottom: SPACING.xs },
  sidebarSpinner: { marginVertical: SPACING.xl },
  sidebarEmptyWrap: { alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.xl },
  sidebarEmpty: { ...TYPOGRAPHY.caption, textAlign: 'center' },
  chatList: { paddingBottom: SPACING.lg },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.sm,
  },
  chatRowText: { flex: 1 },
  chatTitle: { ...TYPOGRAPHY.body, fontWeight: '600' },
  chatMeta: { ...TYPOGRAPHY.caption, fontSize: 11, marginTop: 1 },
  chatDelete: { paddingLeft: SPACING.sm, paddingVertical: SPACING.xs },
});