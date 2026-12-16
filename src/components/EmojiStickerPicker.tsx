import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  AtSign,
  Ban,
  Bell,
  Bookmark,
  Calendar,
  ChartLine,
  Check,
  Circle,
  Clock,
  Copy,
  Diamond,
  DollarSign,
  Download,
  Eye,
  Flag,
  Flame,
  Gem,
  Hash,
  Heart,
  HelpCircle,
  Home,
  Info,
  KeyRound,
  Link2,
  Lock,
  MapPin,
  Medal,
  MessageCircle,
  Minus,
  Pause,
  Percent,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  Square,
  Star,
  StopCircle,
  Target,
  Trash2,
  TrendingDown,
  Triangle,
  Trophy,
  Unlock,
  Upload,
  User,
  Users,
  Wallet,
  AlertTriangle,
  Zap,
  Pencil,
  X,
} from 'lucide-react';
import {
  EMOJI_CATEGORIES,
  ICON_CATALOG,
  STICKER_ITEMS,
  loadRecentEmojis,
  pushRecentEmoji,
  type EmojiCategoryId,
  type EmojiPickerMode,
} from '../data/emojiCatalog';

export type EmojiMarkKind = 'emoji' | 'sticker' | 'icon';

export interface EmojiPickPayload {
  kind: EmojiMarkKind;
  char: string;
}

interface EmojiStickerPickerProps {
  onPick: (payload: EmojiPickPayload) => void;
}

const MODE_TABS: Array<{ id: EmojiPickerMode; label: string }> = [
  { id: 'emojis', label: '表情符号' },
  { id: 'stickers', label: '贴纸' },
  { id: 'icons', label: '图标' },
];

const ICON_SIZE = 18;

function iconNode(id: string): ReactNode {
  const props = { size: ICON_SIZE, strokeWidth: 1.75 as const };
  const flip: CSSProperties = { transform: 'rotate(180deg)' };
  switch (id) {
    case 'star':
      return <Star {...props} />;
    case 'heart':
      return <Heart {...props} />;
    case 'check':
      return <Check {...props} />;
    case 'x':
      return <X {...props} />;
    case 'plus':
      return <Plus {...props} />;
    case 'minus':
      return <Minus {...props} />;
    case 'arrow-up':
      return <ArrowUp {...props} />;
    case 'arrow-down':
      return <ArrowDown {...props} />;
    case 'arrow-left':
      return <ArrowLeft {...props} />;
    case 'arrow-right':
      return <ArrowRight {...props} />;
    case 'arrow-up-right':
      return <ArrowUpRight {...props} />;
    case 'arrow-down-right':
      return <ArrowDownRight {...props} />;
    case 'triangle':
      return <Triangle {...props} />;
    case 'triangle-down':
      return <Triangle {...props} style={flip} />;
    case 'diamond':
      return <Diamond {...props} />;
    case 'circle':
      return <Circle {...props} fill="currentColor" />;
    case 'ring':
      return <Circle {...props} />;
    case 'square':
      return <Square {...props} />;
    case 'flag':
      return <Flag {...props} />;
    case 'pin':
      return <MapPin {...props} />;
    case 'target':
      return <Target {...props} />;
    case 'bolt':
      return <Zap {...props} />;
    case 'flame':
      return <Flame {...props} />;
    case 'bell':
      return <Bell {...props} />;
    case 'lock':
      return <Lock {...props} />;
    case 'unlock':
      return <Unlock {...props} />;
    case 'key':
      return <KeyRound {...props} />;
    case 'link':
      return <Link2 {...props} />;
    case 'search':
      return <Search {...props} />;
    case 'info':
      return <Info {...props} />;
    case 'warning':
      return <AlertTriangle {...props} />;
    case 'ban':
      return <Ban {...props} />;
    case 'question':
      return <HelpCircle {...props} />;
    case 'exclaim':
      return <AlertTriangle {...props} />;
    case 'at':
      return <AtSign {...props} />;
    case 'hash':
      return <Hash {...props} />;
    case 'dollar':
      return <DollarSign {...props} />;
    case 'percent':
      return <Percent {...props} />;
    case 'chart':
      return <ChartLine {...props} />;
    case 'chart-down':
      return <TrendingDown {...props} />;
    case 'money':
      return <Wallet {...props} />;
    case 'gem':
      return <Gem {...props} />;
    case 'rocket':
      return <Rocket {...props} />;
    case 'trophy':
      return <Trophy {...props} />;
    case 'medal':
      return <Medal {...props} />;
    case 'eye':
      return <Eye {...props} />;
    case 'speech':
      return <MessageCircle {...props} />;
    case 'note':
      return <Pencil {...props} />;
    case 'bookmark':
      return <Bookmark {...props} />;
    case 'calendar':
      return <Calendar {...props} />;
    case 'clock':
      return <Clock {...props} />;
    case 'home':
      return <Home {...props} />;
    case 'user':
      return <User {...props} />;
    case 'users':
      return <Users {...props} />;
    case 'settings':
      return <Settings {...props} />;
    case 'trash':
      return <Trash2 {...props} />;
    case 'edit':
      return <Pencil {...props} />;
    case 'copy':
      return <Copy {...props} />;
    case 'download':
      return <Download {...props} />;
    case 'upload':
      return <Upload {...props} />;
    case 'refresh':
      return <RefreshCw {...props} />;
    case 'play':
      return <Play {...props} />;
    case 'pause':
      return <Pause {...props} />;
    case 'stop':
      return <StopCircle {...props} />;
    default:
      return <Star {...props} />;
  }
}

export function EmojiStickerPicker({ onPick }: EmojiStickerPickerProps) {
  const [mode, setMode] = useState<EmojiPickerMode>('emojis');
  const [category, setCategory] = useState<EmojiCategoryId>('recent');
  const [recent, setRecent] = useState<string[]>(() => loadRecentEmojis());

  const emojiSections = useMemo(() => {
    if (mode !== 'emojis') return [];
    return EMOJI_CATEGORIES.map((cat) => ({
      id: cat.id,
      title: cat.title,
      items: cat.id === 'recent' ? recent : cat.items,
    }));
  }, [mode, recent]);

  const handlePickEmoji = (char: string, kind: EmojiMarkKind) => {
    if (kind === 'emoji' || kind === 'sticker') {
      setRecent(pushRecentEmoji(char));
    }
    onPick({ kind, char });
  };

  const jumpToCategory = (id: EmojiCategoryId) => {
    setCategory(id);
    requestAnimationFrame(() => {
      const root = document.querySelector('.tv-emoji-body');
      const el = document.getElementById(`emoji-sec-${id}`);
      if (root && el) {
        root.scrollTo({ top: Math.max(0, el.offsetTop - 4), behavior: 'smooth' });
      }
    });
  };

  return (
    <div className="tv-emoji-picker">
      {mode === 'emojis' && (
        <div className="tv-emoji-cats" role="tablist" aria-label="表情分类">
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              className={`tv-emoji-cat ${category === cat.id ? 'active' : ''}`}
              title={cat.title}
              onClick={() => jumpToCategory(cat.id)}
            >
              <span aria-hidden>{cat.tab}</span>
            </button>
          ))}
        </div>
      )}

      <div className="tv-emoji-body">
        {mode === 'emojis' &&
          emojiSections.map((sec) => (
            <div key={sec.id} id={`emoji-sec-${sec.id}`} className="tv-emoji-section">
              <div className="tv-emoji-section-title">{sec.title}</div>
              {sec.items.length === 0 ? (
                <div className="tv-emoji-empty">暂无最近使用</div>
              ) : (
                <div className="tv-emoji-grid">
                  {sec.items.map((char, i) => (
                    <button
                      key={`${sec.id}-${char}-${i}`}
                      type="button"
                      className="tv-emoji-cell"
                      title={char}
                      onClick={() => handlePickEmoji(char, 'emoji')}
                    >
                      {char}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}

        {mode === 'stickers' && (
          <div className="tv-emoji-section">
            <div className="tv-emoji-section-title">贴纸</div>
            <div className="tv-emoji-grid tv-sticker-grid">
              {STICKER_ITEMS.map((char, i) => (
                <button
                  key={`sticker-${char}-${i}`}
                  type="button"
                  className="tv-emoji-cell tv-sticker-cell"
                  title={char}
                  onClick={() => handlePickEmoji(char, 'sticker')}
                >
                  {char}
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'icons' && (
          <div className="tv-emoji-section">
            <div className="tv-emoji-section-title">图标</div>
            <div className="tv-emoji-grid tv-icon-grid">
              {ICON_CATALOG.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="tv-emoji-cell tv-icon-cell"
                  title={item.label}
                  onClick={() => handlePickEmoji(item.glyph, 'icon')}
                >
                  {iconNode(item.id)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="tv-emoji-modes" role="tablist" aria-label="图标与贴纸模式">
        {MODE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mode === tab.id}
            className={`tv-emoji-mode ${mode === tab.id ? 'active' : ''}`}
            onClick={() => {
              setMode(tab.id);
              if (tab.id === 'emojis') setCategory('recent');
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}
