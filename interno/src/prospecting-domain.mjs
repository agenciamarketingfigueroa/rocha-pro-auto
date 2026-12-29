export const prospectingUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const stages = ['new','contacted','waiting','interested','visit','proposal','negotiation','converted','lost'];
const channels = ['whatsapp','phone','instagram','visit','other'];
const priorities = ['P1','P2','P3'];
const textLimits = {
  company:200, city:200, segment:200, brands:2000, phone:200, social:2000,
  address:2000, starting_point:2000, map_url:2000, additional_source:2000,
  source_contacted:200, source_notes:12000, contact_name:200, products:2000,
  notes:12000, loss_reason:2000, next_action:2000,
};
const editableFields = [...Object.keys(textLimits), 'priority', 'stage', 'owner_id', 'next_action_at'];
const interactionFields = ['stage','next_action','next_action_at'];
const invalidText = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|[\ud800-\udfff]/u;

export class ProspectingInputError extends Error {}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function textValue(key, value, length = textLimits[key]) {
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > length || invalidText.test(value)) {
    throw new ProspectingInputError('Um dos campos contém texto inválido ou acima do limite.');
  }
  return value.trim() || null;
}

function prospectingDate(value) {
  if (value === null) return null;
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(value);
  if (match) {
    const [, year, month, day] = match;
    const leap = Number(year) % 4 === 0 && (Number(year) % 100 !== 0 || Number(year) % 400 === 0);
    const monthEnd = [31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31][Number(month) - 1];
    if (Number(year) > 0 && Number(day) > 0 && Number(day) <= monthEnd && Number.isFinite(Date.parse(value))) {
      const normalized = new Date(value).toISOString();
      if (/^(?!0000)[0-9]{4}-/.test(normalized)) return normalized;
    }
  }
  throw new ProspectingInputError('Informe uma data e hora válidas.');
}

function editableValue(key, value, allowedOwner) {
  if (Object.hasOwn(textLimits, key)) return textValue(key, value);
  if (key === 'next_action_at') return prospectingDate(value);
  if (key === 'priority' && (value === null || priorities.includes(value))) return value;
  if (key === 'stage' && stages.includes(value)) return value;
  if (key === 'owner_id' && (value === null || (typeof value === 'string' && prospectingUuid.test(value) && allowedOwner(value.toLowerCase())))) {
    return value === null ? null : value.toLowerCase();
  }
  throw new ProspectingInputError('Confira etapa, prioridade e responsável.');
}

function versionOf(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) {
    throw new ProspectingInputError('Abra a versão atual da ficha antes de salvar.');
  }
  return value;
}

export function prospectingMutation(action, body, allowedOwner) {
  if (!object(body)) throw new ProspectingInputError('Confira os dados enviados.');
  const {version, channel, summary, occurred_at, ...fields} = body;
  const interaction = action === 'interact';
  const allowed = interaction ? interactionFields : editableFields;
  if (Object.keys(fields).some(key => !allowed.includes(key)) ||
      (!interaction && ['channel','summary','occurred_at'].some(key => Object.hasOwn(body,key))) ||
      (action === 'create' && Object.hasOwn(body, 'version'))) {
    throw new ProspectingInputError('O formulário contém um campo desconhecido.');
  }
  const clean = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, editableValue(key, value, allowedOwner)]));
  if ((action === 'create' || Object.hasOwn(clean, 'company')) && !clean.company) {
    throw new ProspectingInputError('Informe o nome da empresa.');
  }
  if (action === 'create') return {fields:clean};
  if (!interaction) {
    if (!Object.keys(clean).length) throw new ProspectingInputError('Escolha o que deseja alterar.');
    return {version:versionOf(version), fields:clean};
  }
  const description = textValue('summary', summary ?? null, 4000);
  if (!channels.includes(channel) || !description) throw new ProspectingInputError('Informe o canal e o resultado do contato.');
  const occurredAt = occurred_at === undefined ? null : prospectingDate(occurred_at);
  return {version:versionOf(version), channel, summary:description, ...(occurredAt ? {occurred_at:occurredAt} : {}), fields:clean};
}

const columnByHeader = {
  'loja oficina':'company', 'prioridade':'priority', 'municipio':'city', 'area de atuacao':'segment',
  'marcas identificadas':'brands', 'telefone comercial':'phone', 'rede social':'social',
  'endereco':'address', 'por onde comecar':'starting_point', 'link do mapa':'map_url', 'mapa':'map_url',
  'fonte adicional':'additional_source', 'contatado':'source_contacted', 'retorno observacoes':'source_notes',
};
const columnCount = new Set(Object.values(columnByHeader)).size;
const maxRows = 1000;
const sourcePriorities = {
  'p1 servico de aplicacao':'P1',
  'p2 especialista de marca':'P2',
  'p3 revenda ou oficina geral':'P3',
};

function headerKey(value) {
  return value.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}

function readCsv(source, separator, headerOnly = false) {
  const records = [];
  let record = [];
  let value = '';
  let quoted = false;
  let closed = false;
  const endField = () => {
    record.push(value);
    if (record.length > 60) throw new ProspectingInputError('O CSV tem colunas demais.');
    value = '';
    closed = false;
  };
  const endRecord = () => {
    endField();
    if (record.some(cell => cell.trim())) {
      records.push(record);
      if (records.length > maxRows + 1) throw new ProspectingInputError('O CSV tem mais de 1.000 registros.');
    }
    record = [];
  };
  for (let position = 0; position < source.length; position++) {
    const character = source[position];
    if (quoted) {
      if (character === '"') {
        if (source[position + 1] === '"') {
          value += '"';
          position++;
        } else {
          quoted = false;
          closed = true;
        }
      } else value += character;
      continue;
    }
    if (character === separator) {
      endField();
    } else if (character === '\n' || character === '\r') {
      endRecord();
      if (headerOnly && records.length) break;
      if (character === '\r' && source[position + 1] === '\n') position++;
    } else if (character === '"' && !value && !closed) {
      quoted = true;
    } else {
      if (closed || character === '"') throw new ProspectingInputError('Confira as aspas e os separadores do CSV.');
      value += character;
    }
  }
  if (quoted) throw new ProspectingInputError('O CSV contém um campo entre aspas sem fechamento.');
  if (closed || value || record.length) endRecord();
  return records;
}

function csvPriority(value) {
  const priority = value.trim().toUpperCase();
  if (!priority) return null;
  if (priorities.includes(priority)) return priority;
  const sourceLabel = headerKey(value);
  if (Object.hasOwn(sourcePriorities,sourceLabel)) return sourcePriorities[sourceLabel];
  throw new ProspectingInputError('Use P1, P2 ou P3 na coluna Prioridade.');
}

export function prospectsFromCsv(csv) {
  if (typeof csv !== 'string' || !csv.trim() || invalidText.test(csv)) {
    throw new ProspectingInputError('Selecione um CSV UTF-8 válido da aba Prospecção.');
  }
  if (new TextEncoder().encode(csv).length > 500000) throw new ProspectingInputError('O CSV excede o limite de 500 KB.');
  let delimiter, columns;
  const source = csv.replace(/^\uFEFF/, '');
  for (const separator of [',',';']) {
    try {
      const [header] = readCsv(source, separator, true);
      const mapped = header?.map(value => {
        const key = headerKey(value);
        return Object.hasOwn(columnByHeader, key) ? columnByHeader[key] : null;
      });
      if (mapped && mapped.filter(Boolean).length === columnCount && new Set(mapped.filter(Boolean)).size === columnCount) {
        delimiter = separator;
        columns = mapped;
        break;
      }
    } catch (error) {
      if (!(error instanceof ProspectingInputError)) throw error;
    }
  }
  if (!delimiter) throw new ProspectingInputError('Confira o formato e as 13 colunas da aba Prospecção.');
  const [, ...records] = readCsv(source,delimiter);
  if (!records.length) throw new ProspectingInputError('O CSV não contém leads.');

  const totals = {P1:0,P2:0,P3:0,unassigned:0};
  const rows = records.map((record, index) => {
    try {
      if (record.some((value, column) => value.trim() && !columns[column])) {
        throw new ProspectingInputError('Há dados em uma coluna sem identificação.');
      }
      const fields = {};
      for (const [column,key] of columns.entries()) {
        if (!key) continue;
        const raw = record[column] ?? '';
        fields[key] = key === 'priority' ? csvPriority(raw) : textValue(key,raw);
      }
      if (!fields.company) throw new ProspectingInputError('Informe o nome da empresa.');
      totals[fields.priority ?? 'unassigned']++;
      return fields;
    } catch (error) {
      if (!(error instanceof ProspectingInputError)) throw error;
      throw new ProspectingInputError(`Registro ${index + 1}. ${error.message}`);
    }
  });
  return {rows, total:rows.length, priorities:totals};
}
