import { useRef } from 'react';
import { Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import { Check } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Banner, Chip, Pill, T } from '@/components/ui';
import { fillGaps, inlineFields, promptParts, richRuns, sectionBlocks, type ScriptBlock, type ScriptField, type ScriptPrompt, type ScriptSection, type ScriptValues } from './data';

type Change = (fieldId: string, value: unknown) => void;

const TEXT = '#f0eeee';

function PromptText({ prompt, values }: { prompt: ScriptPrompt; values: ScriptValues }) {
  const tone = prompt.badgeColor === 'orange' ? 'yellow' : prompt.badgeColor === 'red' ? 'red' : 'green';
  const body = prompt.field ? promptParts(prompt, values) : null;
  return (
    <View style={{ gap: 6 }}>
      <T size={17} lh={1.45} color={prompt.italic ? colors.sub : TEXT}>
        {body ? (
          <>
            {body.before}
            <T size={17} weight="600" color={body.filled ? colors.green : colors.yellow}>
              {body.value}
            </T>
            {body.after}
          </>
        ) : (
          richRuns(fillGaps(prompt.text ?? '', values)).map((run, i) => (
            <T key={i} size={17} weight={run.bold ? '600' : '400'} color={prompt.italic ? colors.sub : run.bold ? colors.text : TEXT}>
              {run.text}
            </T>
          ))
        )}
      </T>
      {prompt.badge ? (
        <View style={{ alignSelf: 'flex-start', paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: tone === 'yellow' ? colors.yellowDim : tone === 'red' ? colors.redDim : colors.greenDim }}>
          <T size={13} weight="600" lh={1.3} color={tone === 'yellow' ? colors.yellow : tone === 'red' ? colors.red : colors.green}>
            {prompt.badge}
          </T>
        </View>
      ) : null}
    </View>
  );
}

/** Value over its label, typed in place (the design's fill-in tile). */
function FieldTile({ field, value, onChange }: { field: ScriptField; value: unknown; onChange: Change }) {
  const input = useRef<TextInputInstance>(null);
  if (field.type === 'checkbox') {
    const on = Boolean(value);
    return (
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={field.label}
        accessibilityState={{ checked: on }}
        onPress={() => onChange(field.id, !on)}
        style={{ minHeight: 58, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.card2, flexDirection: 'row', alignItems: 'center', gap: 10 }}
      >
        <View style={{ width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.green : 'transparent', borderWidth: on ? 0 : 1.5, borderColor: colors.lineStrong }}>
          {on ? <Check size={16} color={colors.onGreen} strokeWidth={3} /> : null}
        </View>
        <T size={15} weight="600" style={{ flex: 1 }} numberOfLines={2}>
          {field.label}
        </T>
      </Pressable>
    );
  }
  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()} style={{ minHeight: 58, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.card2, gap: 2, justifyContent: 'center' }}>
      <TextInput
        ref={input}
        accessibilityLabel={field.label}
        value={typeof value === 'string' ? value : ''}
        onChangeText={(next) => onChange(field.id, next)}
        placeholder={field.placeholder || `[${field.label.toUpperCase()}]`}
        placeholderTextColor="#6f6c6c"
        selectionColor={colors.green}
        autoCorrect={false}
        style={{ padding: 0, minHeight: 22, fontSize: 15, fontFamily: fontFor('600'), color: colors.text }}
      />
      <T size={12} color={colors.label} numberOfLines={1}>
        {field.label}
      </T>
    </Pressable>
  );
}

function FieldTiles({ fields, values, onChange }: { fields: ScriptField[]; values: ScriptValues; onChange: Change }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {fields.map((field) => (
        <View key={field.id} style={{ flexBasis: field.fullWidth || fields.length === 1 ? '100%' : '47%', flexGrow: 1, minWidth: 0 }}>
          <FieldTile field={field} value={values[field.id]} onChange={onChange} />
        </View>
      ))}
    </View>
  );
}

function Block({ block, values, onChange }: { block: ScriptBlock; values: ScriptValues; onChange: Change }) {
  switch (block.kind) {
    case 'prompt':
      return <PromptText prompt={block.prompt} values={values} />;
    case 'fields':
      return <FieldTiles fields={block.fields} values={values} onChange={onChange} />;
    case 'tip':
      return (
        <T size={14} lh={1.4} color={colors.cyan}>
          {block.text}
        </T>
      );
    case 'warning':
      return <Banner tone="yellow" text={block.text} />;
    case 'checklist':
      return (
        <View style={{ gap: 8 }}>
          {block.items.map((item) => (
            <View key={item} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.greenDim, alignItems: 'center', justifyContent: 'center' }}>
                <Check size={14} color={colors.green} strokeWidth={3} />
              </View>
              <T size={15} color="#e4e2e2" style={{ flex: 1 }}>
                {item}
              </T>
            </View>
          ))}
        </View>
      );
    case 'group': {
      const picked = Array.isArray(values[block.group.id]) ? (values[block.group.id] as string[]) : [];
      return (
        <View style={{ gap: 8 }}>
          <T size={14} weight="500" color={colors.textDim} lh={1.35}>
            {block.group.label}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {block.group.options.map((opt) => {
              const on = picked.includes(opt);
              return <Chip key={opt} text={opt} selected={on} onPress={() => onChange(block.group.id, on ? picked.filter((o) => o !== opt) : [...picked, opt])} />;
            })}
          </View>
        </View>
      );
    }
    case 'tiers':
      return (
        <View style={{ gap: 8 }}>
          {block.tiers.map((tier) => (
            <View key={tier.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pill text={`${tier.emoji} ${tier.label}`} tone="neutral" height={32} />
              <View style={{ flex: 1 }}>
                <FieldTile field={{ id: tier.id, label: 'Price', type: 'text', placeholder: tier.placeholder }} value={values[tier.id]} onChange={onChange} />
              </View>
            </View>
          ))}
        </View>
      );
    default:
      return null;
  }
}

/** The open section of a script: spoken lines with the fill-ins substituted, then the fields to type into. */
export function SectionBody({ section, values, onChange }: { section: ScriptSection; values: ScriptValues; onChange: Change }) {
  // "Client Name: ___" lines are covered by the fill-in tile, so they are not repeated as text.
  const blocks = sectionBlocks(section).filter((b) => !(b.kind === 'prompt' && b.prompt.field && !b.prompt.text));
  const inline = inlineFields(section);
  // Inline fill-ins get their tiles right after the opening lines that use them.
  const firstOther = blocks.findIndex((b) => b.kind !== 'prompt');
  const inlineAt = firstOther === -1 ? blocks.length : firstOther;
  const tiles = inline.length ? <FieldTiles key="inline" fields={inline} values={values} onChange={onChange} /> : null;
  return (
    <View style={{ gap: 12 }}>
      {blocks.slice(0, inlineAt).map((block, i) => (
        <Block key={`a${i}`} block={block} values={values} onChange={onChange} />
      ))}
      {tiles}
      {blocks.slice(inlineAt).map((block, i) => (
        <Block key={`b${i}`} block={block} values={values} onChange={onChange} />
      ))}
    </View>
  );
}
