/**
 * AFL Docs Checklist — frontend + API + persistência em Google Sheets
 *
 * Todo o aplicativo (React) é servido por este script via HtmlService.
 * O frontend chama o backend por google.script.run, sem CORS e sem
 * necessidade de VITE_API_URL em produção.
 *
 * Para atualizar a interface: npm run build:gas && clasp push
 * Depois crie uma nova versão da implantação do Web App.
 */

var VERSION = '1.2.0';

var SHEETS = {
  templates: 'Templates',
  templateItems: 'TemplateItems',
  checklists: 'Checklists',
  checklistItems: 'ChecklistItems',
  history: 'History',
};

var HEADERS = {
  Templates: ['id', 'name', 'description', 'category', 'createdAt', 'updatedAt'],
  TemplateItems: ['id', 'templateId', 'section', 'title', 'description', 'required', 'order'],
  Checklists: [
    'id',
    'templateId',
    'templateName',
    'title',
    'assignee',
    'notes',
    'status',
    'createdAt',
    'updatedAt',
    'completedAt',
  ],
  ChecklistItems: [
    'id',
    'checklistId',
    'templateItemId',
    'section',
    'title',
    'description',
    'required',
    'order',
    'status',
    'reason',
    'reviewedBy',
    'reviewedAt',
  ],
  History: ['id', 'timestamp', 'actor', 'action', 'entityType', 'entityId', 'entityName', 'details'],
};

/* ------------------------------------------------------------------ */
/* Entrada HTTP                                                        */
/* ------------------------------------------------------------------ */

function doGet(e) {
  var params = (e && e.parameter) || {};

  // Sem action: entrega o aplicativo React (build embutido em Index.html).
  if (!params.action) {
    return renderApp();
  }

  if (params.action === 'health') {
    var spreadsheetName = null;
    var spreadsheetUrl = null;
    var setupError = null;
    try {
      ensureSetup();
      var spreadsheet = getSpreadsheet();
      spreadsheetName = spreadsheet.getName();
      spreadsheetUrl = spreadsheet.getUrl();
    } catch (error) {
      setupError = errorMessage(error);
    }
    var health = {
      status: spreadsheetName ? 'ok' : 'needs_setup',
      version: VERSION,
      tokenRequired: Boolean(getApiToken()),
      spreadsheet: spreadsheetName,
      spreadsheetUrl: spreadsheetUrl,
      setupError: setupError,
    };
    return jsonOut({ ok: true, data: health });
  }

  // Somente leituras são permitidas via GET (útil para testar no navegador).
  var readActions = ['listTemplates', 'getTemplate', 'listChecklists', 'getChecklist', 'listHistory'];
  if (readActions.indexOf(params.action) === -1) {
    return jsonOut({ ok: false, error: 'Ação não permitida via GET. Use POST.' });
  }

  try {
    checkToken(params.token);
    ensureSetup();
    return jsonOut({ ok: true, data: handleAction(params) });
  } catch (error) {
    return jsonOut({ ok: false, error: errorMessage(error) });
  }
}

function doPost(e) {
  var payload = {};
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (error) {
    return jsonOut({ ok: false, error: 'Corpo da requisição não é um JSON válido.' });
  }

  try {
    checkToken(payload.token);
    ensureSetup();
    return jsonOut({ ok: true, data: handleAction(payload) });
  } catch (error) {
    return jsonOut({ ok: false, error: errorMessage(error) });
  }
}

/**
 * Entrega o frontend compilado (npm run build:gas) como página do Web App.
 */
function renderApp() {
  try {
    return HtmlService.createTemplateFromFile('Index')
      .evaluate()
      .setTitle('AFL Docs Checklist')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (error) {
    return HtmlService.createHtmlOutput(
      '<h1>AFL Docs Checklist</h1>' +
        '<p>O frontend ainda não foi publicado. Execute <code>npm run build:gas</code> e ' +
        '<code>clasp push</code>, depois crie uma nova versão da implantação.</p>' +
        '<pre>' +
        errorMessage(error) +
        '</pre>',
    );
  }
}

/**
 * Inclui partials gerados pelo build-gas dentro do Index.
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Ponto de entrada chamado pelo frontend via google.script.run.
 */
function apiRequest(payload) {
  try {
    ensureSetup();
    var request = payload || {};
    if (!request.action) throw new Error('Ação não informada.');
    return { ok: true, data: handleAction(request) };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

function handleAction(payload) {
  var action = String(payload.action || '');
  switch (action) {
    case 'listTemplates':
      return listTemplates();
    case 'getTemplate':
      return getTemplateById(String(payload.id || ''));
    case 'saveTemplate':
      return saveTemplate(payload);
    case 'deleteTemplate':
      return deleteTemplate(payload);
    case 'listChecklists':
      return listChecklists();
    case 'getChecklist':
      return getChecklistById(String(payload.id || ''));
    case 'createChecklist':
      return createChecklist(payload);
    case 'updateChecklist':
      return updateChecklist(payload);
    case 'reviewItem':
      return reviewItem(payload);
    case 'completeChecklist':
      return completeChecklist(payload);
    case 'reopenChecklist':
      return reopenChecklist(payload);
    case 'deleteChecklist':
      return deleteChecklist(payload);
    case 'listHistory':
      return listHistory(payload.limit);
    default:
      throw new Error('Ação desconhecida: ' + action);
  }
}

function jsonOut(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function errorMessage(error) {
  return error && error.message ? error.message : String(error);
}

function getApiToken() {
  return PropertiesService.getScriptProperties().getProperty('API_TOKEN');
}

function checkToken(token) {
  var expected = getApiToken();
  if (expected && String(token || '') !== expected) {
    throw new Error('Não autorizado: token inválido ou ausente.');
  }
}

/* ------------------------------------------------------------------ */
/* Setup / schema                                                      */
/* ------------------------------------------------------------------ */

/**
 * Execute manualmente no editor do Apps Script para preparar a planilha.
 */
function setup() {
  ensureSetup();
  var spreadsheet = getSpreadsheet();
  var result = 'Planilha preparada: ' + spreadsheet.getName() + ' — ' + spreadsheet.getUrl();
  Logger.log(result);
  return result;
}

function ensureSetup() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Object.keys(HEADERS).forEach(function (name) {
      ensureSheet(name, HEADERS[name]);
    });

    // O seed roda uma única vez. Assim, apagar todos os templates não recria exemplos.
    var properties = PropertiesService.getScriptProperties();
    if (properties.getProperty('SEEDED') !== 'true') {
      seedIfEmpty();
      properties.setProperty('SEEDED', 'true');
    }
  } finally {
    lock.releaseLock();
  }
}

function getSpreadsheet() {
  var properties = PropertiesService.getScriptProperties();
  var spreadsheetId = properties.getProperty('SPREADSHEET_ID');

  if (spreadsheetId) {
    return SpreadsheetApp.openById(spreadsheetId);
  }

  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }

  // Script independente sem planilha configurada: cria uma automaticamente.
  try {
    var created = SpreadsheetApp.create('AFL Docs Checklist — Dados');
    var defaultSheet = created.getSheetByName('Sheet1');
    if (defaultSheet) {
      created.deleteSheet(defaultSheet);
    }
    properties.setProperty('SPREADSHEET_ID', created.getId());
    Logger.log('Planilha criada automaticamente: ' + created.getUrl());
    return created;
  } catch (error) {
    throw new Error(
      'Não foi possível criar a planilha automaticamente. Abra o editor do Apps Script, ' +
        'execute setup() e autorize o acesso. Detalhe: ' +
        errorMessage(error),
    );
  }
}

function ensureSheet(name, headers) {
  var spreadsheet = getSpreadsheet();
  var sheet = spreadsheet.getSheetByName(name);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#f4f4f4')
      .setFontFamily('IBM Plex Sans')
      .setFontSize(10);
    sheet.autoResizeColumns(1, headers.length);
    return sheet;
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }

  return sheet;
}

function seedIfEmpty() {
  var existing = readObjects(SHEETS.templates);
  if (existing.length > 0) return;

  var now = nowIso();
  var templates = [
    {
      id: 'tpl-seed-documentacao',
      name: 'Publicação de documentação',
      description: 'Valida conteúdo, revisão e publicação de uma página ou seção de documentação.',
      category: 'Documentação',
      items: [
        ['Conteúdo', 'Sumário e links internos revisados', 'Todos os links do sumário apontam para as páginas corretas e não há âncoras quebradas.', true],
        ['Conteúdo', 'Exemplos de código testados', 'Os snippets foram executados na versão atual e os resultados exibidos conferem.', true],
        ['Conteúdo', 'Changelog atualizado', 'A página de changelog contém as mudanças desta versão, com links para os PRs.', false],
        ['Revisão', 'Revisão técnica concluída', 'Outra pessoa do time revisou os detalhes técnicos e aprovou o conteúdo.', true],
        ['Revisão', 'Ortografia e gramática revisadas', 'Texto revisado com apoio de corretor e sem erros de digitação conhecidos.', false],
        ['Publicação', 'Build da documentação sem erros', 'O pipeline de build concluiu com sucesso e sem warnings bloqueantes.', true],
        ['Publicação', 'Página publicada e acessível', 'A página responde em produção e o menu de navegação aponta para ela.', true],
        ['Publicação', 'Link compartilhado nos canais internos', 'Divulgação feita no canal de produto e no canal de engenharia.', false],
      ],
    },
    {
      id: 'tpl-seed-release',
      name: 'Homologação de release',
      description: 'Checklist de qualidade, segurança e deploy para liberar uma nova versão.',
      category: 'Qualidade',
      items: [
        ['Qualidade', 'Testes de regressão executados', 'Suíte de regressão executada no ambiente de homologação com resultado verde.', true],
        ['Qualidade', 'Critérios de aceite validados', 'Cada história do release teve os critérios de aceite conferidos pelo responsável.', true],
        ['Qualidade', 'Defeitos críticos zerados', 'Não há bugs de severidade crítica ou alta abertos para esta versão.', true],
        ['Segurança', 'Dependências sem vulnerabilidades críticas', 'Relatório de análise de dependências revisado; nenhuma vulnerabilidade crítica pendente.', true],
        ['Segurança', 'Permissões e acessos revisados', 'Novos endpoints e recursos possuem as permissões corretas e seguem o menor privilégio.', false],
        ['Deploy', 'Backup realizado', 'Backup do banco e dos artefatos concluído antes da janela de deploy.', true],
        ['Deploy', 'Plano de rollback definido', 'Responsável, comandos e critérios de acionamento do rollback documentados.', true],
        ['Deploy', 'Monitoramento ativo após deploy', 'Dashboards e alertas acompanhados por 30 minutos após a publicação.', true],
      ],
    },
  ];

  templates.forEach(function (template) {
    appendRecord(SHEETS.templates, {
      id: template.id,
      name: template.name,
      description: template.description,
      category: template.category,
      createdAt: now,
      updatedAt: now,
    });

    template.items.forEach(function (item, index) {
      appendRecord(SHEETS.templateItems, {
        id: uid(),
        templateId: template.id,
        section: item[0],
        title: item[1],
        description: item[2],
        required: item[3],
        order: index,
      });
    });

    logHistory('Sistema', 'template.created', 'template', template.id, template.name, {
      itemCount: template.items.length,
      seeded: true,
    });
  });
}

/* ------------------------------------------------------------------ */
/* Helpers de planilha                                                 */
/* ------------------------------------------------------------------ */

function withLock(callback) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function normalizeCell(value) {
  if (value instanceof Date) return value.toISOString();
  if (value === null || value === undefined) return '';
  return value;
}

function toText(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function toBool(value) {
  return value === true || String(value).toLowerCase() === 'true';
}

function toNumber(value, fallback) {
  var number = Number(value);
  return isNaN(number) ? fallback : number;
}

function nowIso() {
  return new Date().toISOString();
}

function uid() {
  return Utilities.getUuid();
}

function actorName(actor) {
  return toText(actor) || 'Sistema';
}

function readObjects(sheetName) {
  var sheet = getSpreadsheet().getSheetByName(sheetName);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  if (lastRow < 2 || lastColumn < 1) return [];

  var values = sheet.getRange(1, 1, lastRow, lastColumn).getValues();
  var headers = values[0].map(function (header) {
    return String(header);
  });

  var result = [];
  for (var rowIndex = 1; rowIndex < values.length; rowIndex++) {
    var row = values[rowIndex];
    if (!row.some(function (cell) { return cell !== '' && cell !== null; })) continue;
    var record = {};
    headers.forEach(function (header, columnIndex) {
      if (header) record[header] = normalizeCell(row[columnIndex]);
    });
    result.push(record);
  }
  return result;
}

function getSheetHeaders(sheetName) {
  var sheet = getSpreadsheet().getSheetByName(sheetName);
  var lastColumn = sheet.getLastColumn();
  if (lastColumn === 0) return HEADERS[sheetName];
  return sheet
    .getRange(1, 1, 1, lastColumn)
    .getValues()[0]
    .map(function (header) {
      return String(header);
    })
    .filter(function (header) {
      return header !== '';
    });
}

function formatCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function appendRecord(sheetName, record) {
  var sheet = getSpreadsheet().getSheetByName(sheetName);
  var headers = getSheetHeaders(sheetName);
  var row = headers.map(function (header) {
    return formatCell(record[header]);
  });
  sheet.appendRow(row);
}

function updateRecord(sheetName, id, patch) {
  var sheet = getSpreadsheet().getSheetByName(sheetName);
  var headers = getSheetHeaders(sheetName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;

  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  for (var index = 0; index < values.length; index++) {
    if (String(values[index][0]) !== String(id)) continue;
    headers.forEach(function (header, columnIndex) {
      if (Object.prototype.hasOwnProperty.call(patch, header)) {
        values[index][columnIndex] = formatCell(patch[header]);
      }
    });
    sheet.getRange(index + 2, 1, 1, headers.length).setValues([values[index]]);
    return true;
  }
  return false;
}

function deleteWhere(sheetName, predicate) {
  var sheet = getSpreadsheet().getSheetByName(sheetName);
  var headers = getSheetHeaders(sheetName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  var values = sheet.getRange(1, 1, lastRow, headers.length).getValues();
  var headerRow = values[0];
  var kept = values.slice(1).filter(function (row) {
    var record = {};
    headers.forEach(function (header, index) {
      record[header] = normalizeCell(row[index]);
    });
    return !predicate(record);
  });

  sheet.clearContents();
  var output = [headerRow].concat(kept);
  sheet.getRange(1, 1, output.length, headers.length).setValues(output);
}

function logHistory(actor, action, entityType, entityId, entityName, details) {
  appendRecord(SHEETS.history, {
    id: uid(),
    timestamp: nowIso(),
    actor: actorName(actor),
    action: action,
    entityType: entityType,
    entityId: entityId,
    entityName: entityName,
    details: JSON.stringify(details || {}),
  });
}

/* ------------------------------------------------------------------ */
/* Mapeamento                                                          */
/* ------------------------------------------------------------------ */

function rowToTemplate(row) {
  return {
    id: toText(row.id),
    name: toText(row.name),
    description: toText(row.description),
    category: toText(row.category),
    createdAt: toText(row.createdAt),
    updatedAt: toText(row.updatedAt),
  };
}

function rowToTemplateItem(row) {
  return {
    id: toText(row.id),
    section: toText(row.section) || 'Geral',
    title: toText(row.title),
    description: toText(row.description),
    required: toBool(row.required),
    order: toNumber(row.order, 0),
  };
}

function rowToChecklist(row) {
  return {
    id: toText(row.id),
    templateId: toText(row.templateId),
    templateName: toText(row.templateName),
    title: toText(row.title),
    assignee: toText(row.assignee),
    notes: toText(row.notes),
    status: toText(row.status) === 'concluido' ? 'concluido' : 'em_andamento',
    createdAt: toText(row.createdAt),
    updatedAt: toText(row.updatedAt),
    completedAt: toText(row.completedAt),
  };
}

function rowToChecklistItem(row) {
  var status = toText(row.status);
  if (['pendente', 'aprovado', 'reprovado'].indexOf(status) === -1) status = 'pendente';
  return {
    id: toText(row.id),
    templateItemId: toText(row.templateItemId),
    section: toText(row.section) || 'Geral',
    title: toText(row.title),
    description: toText(row.description),
    required: toBool(row.required),
    order: toNumber(row.order, 0),
    status: status,
    reason: toText(row.reason),
    reviewedBy: toText(row.reviewedBy),
    reviewedAt: toText(row.reviewedAt),
  };
}

function rowToHistory(row) {
  var details = {};
  try {
    details = row.details ? JSON.parse(String(row.details)) : {};
  } catch (error) {
    details = { raw: toText(row.details) };
  }
  return {
    id: toText(row.id),
    timestamp: toText(row.timestamp),
    actor: toText(row.actor) || 'Sistema',
    action: toText(row.action),
    entityType: toText(row.entityType) === 'template' ? 'template' : 'checklist',
    entityId: toText(row.entityId),
    entityName: toText(row.entityName),
    details: details,
  };
}

function sortByOrder(a, b) {
  return a.order - b.order;
}

function sortByUpdatedDesc(a, b) {
  return String(b.updatedAt).localeCompare(String(a.updatedAt));
}

function sortByTimestampDesc(a, b) {
  return String(b.timestamp).localeCompare(String(a.timestamp));
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

function listTemplates() {
  var templateItems = readObjects(SHEETS.templateItems);
  return readObjects(SHEETS.templates)
    .map(rowToTemplate)
    .map(function (template) {
      template.items = templateItems
        .filter(function (item) {
          return toText(item.templateId) === template.id;
        })
        .map(rowToTemplateItem)
        .sort(sortByOrder);
      return template;
    })
    .sort(sortByUpdatedDesc);
}

function getTemplateById(id) {
  if (!id) throw new Error('Informe o id do template.');
  var templateRows = readObjects(SHEETS.templates);
  var row = templateRows.filter(function (item) {
    return toText(item.id) === id;
  })[0];
  if (!row) return null;

  var template = rowToTemplate(row);
  template.items = readObjects(SHEETS.templateItems)
    .filter(function (item) {
      return toText(item.templateId) === id;
    })
    .map(rowToTemplateItem)
    .sort(sortByOrder);
  return template;
}

function normalizeTemplateItems(items) {
  return (items || [])
    .map(function (item, index) {
      return {
        id: toText(item.id) || uid(),
        section: toText(item.section) || 'Geral',
        title: toText(item.title),
        description: toText(item.description),
        required: Boolean(item.required),
        order: index,
      };
    })
    .filter(function (item) {
      return item.title !== '';
    });
}

function saveTemplate(payload) {
  return withLock(function () {
    var input = payload.template || {};
    var name = toText(input.name);
    var items = normalizeTemplateItems(input.items);

    if (!name) throw new Error('Informe o nome do template.');
    if (items.length === 0) throw new Error('Adicione pelo menos um item ao template.');

    var actor = actorName(payload.actor);
    var now = nowIso();
    var existing = input.id ? getTemplateById(toText(input.id)) : null;
    var id;

    if (input.id && !existing) throw new Error('Template não encontrado.');

    if (existing) {
      id = existing.id;
      updateRecord(SHEETS.templates, id, {
        name: name,
        description: toText(input.description),
        category: toText(input.category),
        updatedAt: now,
      });
      deleteWhere(SHEETS.templateItems, function (row) {
        return toText(row.templateId) === id;
      });
      logHistory(actor, 'template.updated', 'template', id, name, { itemCount: items.length });
    } else {
      id = uid();
      appendRecord(SHEETS.templates, {
        id: id,
        name: name,
        description: toText(input.description),
        category: toText(input.category),
        createdAt: now,
        updatedAt: now,
      });
      logHistory(actor, 'template.created', 'template', id, name, { itemCount: items.length });
    }

    items.forEach(function (item) {
      appendRecord(SHEETS.templateItems, {
        id: item.id,
        templateId: id,
        section: item.section,
        title: item.title,
        description: item.description,
        required: item.required,
        order: item.order,
      });
    });

    return getTemplateById(id);
  });
}

function deleteTemplate(payload) {
  return withLock(function () {
    var id = toText(payload.id);
    var template = getTemplateById(id);
    if (!template) throw new Error('Template não encontrado.');

    deleteWhere(SHEETS.templates, function (row) {
      return toText(row.id) === id;
    });
    deleteWhere(SHEETS.templateItems, function (row) {
      return toText(row.templateId) === id;
    });

    logHistory(actorName(payload.actor), 'template.deleted', 'template', id, template.name, {
      itemCount: template.items.length,
    });

    return { id: id };
  });
}

/* ------------------------------------------------------------------ */
/* Checklists                                                          */
/* ------------------------------------------------------------------ */

function listChecklists() {
  var checklistItems = readObjects(SHEETS.checklistItems);
  return readObjects(SHEETS.checklists)
    .map(rowToChecklist)
    .map(function (checklist) {
      checklist.items = checklistItems
        .filter(function (item) {
          return toText(item.checklistId) === checklist.id;
        })
        .map(rowToChecklistItem)
        .sort(sortByOrder);
      return checklist;
    })
    .sort(sortByUpdatedDesc);
}

function getChecklistById(id) {
  if (!id) throw new Error('Informe o id do checklist.');
  var row = readObjects(SHEETS.checklists).filter(function (item) {
    return toText(item.id) === id;
  })[0];
  if (!row) return null;

  var checklist = rowToChecklist(row);
  checklist.items = readObjects(SHEETS.checklistItems)
    .filter(function (item) {
      return toText(item.checklistId) === id;
    })
    .map(rowToChecklistItem)
    .sort(sortByOrder);
  return checklist;
}

function createChecklist(payload) {
  return withLock(function () {
    var template = getTemplateById(toText(payload.templateId));
    if (!template) throw new Error('Template não encontrado.');
    if (template.items.length === 0) throw new Error('O template não possui itens.');

    var title = toText(payload.title);
    if (!title) throw new Error('Informe o título do checklist.');

    var id = uid();
    var now = nowIso();
    var actor = actorName(payload.actor);

    appendRecord(SHEETS.checklists, {
      id: id,
      templateId: template.id,
      templateName: template.name,
      title: title,
      assignee: toText(payload.assignee),
      notes: toText(payload.notes),
      status: 'em_andamento',
      createdAt: now,
      updatedAt: now,
      completedAt: '',
    });

    template.items.forEach(function (item) {
      appendRecord(SHEETS.checklistItems, {
        id: uid(),
        checklistId: id,
        templateItemId: item.id,
        section: item.section,
        title: item.title,
        description: item.description,
        required: item.required,
        order: item.order,
        status: 'pendente',
        reason: '',
        reviewedBy: '',
        reviewedAt: '',
      });
    });

    logHistory(actor, 'checklist.created', 'checklist', id, title, {
      templateName: template.name,
      itemCount: template.items.length,
    });

    return getChecklistById(id);
  });
}

function updateChecklist(payload) {
  return withLock(function () {
    var id = toText(payload.id);
    var checklist = getChecklistById(id);
    if (!checklist) throw new Error('Checklist não encontrado.');

    var title = toText(payload.title);
    if (!title) throw new Error('Informe o título do checklist.');

    updateRecord(SHEETS.checklists, id, {
      title: title,
      assignee: toText(payload.assignee),
      notes: toText(payload.notes),
      updatedAt: nowIso(),
    });

    logHistory(actorName(payload.actor), 'checklist.updated', 'checklist', id, title, {
      assignee: toText(payload.assignee),
    });

    return getChecklistById(id);
  });
}

function reviewItem(payload) {
  return withLock(function () {
    var checklistId = toText(payload.checklistId);
    var itemId = toText(payload.itemId);
    var status = toText(payload.status);
    var reason = toText(payload.reason);

    if (['aprovado', 'reprovado'].indexOf(status) === -1) {
      throw new Error('Status inválido. Use "aprovado" ou "reprovado".');
    }
    if (status === 'reprovado' && !reason) {
      throw new Error('Informe o motivo da reprovação.');
    }

    var checklist = getChecklistById(checklistId);
    if (!checklist) throw new Error('Checklist não encontrado.');
    if (checklist.status === 'concluido') {
      throw new Error('Reabra o checklist antes de avaliar itens.');
    }

    var item = checklist.items.filter(function (entry) {
      return entry.id === itemId;
    })[0];
    if (!item) throw new Error('Item não encontrado.');

    var now = nowIso();
    var actor = actorName(payload.actor);

    updateRecord(SHEETS.checklistItems, itemId, {
      status: status,
      reason: status === 'reprovado' ? reason : '',
      reviewedBy: actor,
      reviewedAt: now,
    });
    updateRecord(SHEETS.checklists, checklistId, { updatedAt: now });

    logHistory(actor, 'checklist.item_reviewed', 'checklist', checklistId, checklist.title, {
      itemTitle: item.title,
      section: item.section,
      status: status,
      reason: status === 'reprovado' ? reason : '',
    });

    return getChecklistById(checklistId);
  });
}

function completeChecklist(payload) {
  return withLock(function () {
    var id = toText(payload.id);
    var checklist = getChecklistById(id);
    if (!checklist) throw new Error('Checklist não encontrado.');
    if (checklist.status === 'concluido') return checklist;
    if (checklist.items.length === 0) throw new Error('O checklist não possui itens.');

    var pending = checklist.items.filter(function (item) {
      return item.status === 'pendente';
    }).length;
    if (pending > 0) {
      throw new Error('Avalie todos os itens antes de concluir o checklist.');
    }

    var now = nowIso();
    updateRecord(SHEETS.checklists, id, {
      status: 'concluido',
      completedAt: now,
      updatedAt: now,
    });

    logHistory(actorName(payload.actor), 'checklist.completed', 'checklist', id, checklist.title, {
      approved: checklist.items.filter(function (item) { return item.status === 'aprovado'; }).length,
      rejected: checklist.items.filter(function (item) { return item.status === 'reprovado'; }).length,
    });

    return getChecklistById(id);
  });
}

function reopenChecklist(payload) {
  return withLock(function () {
    var id = toText(payload.id);
    var checklist = getChecklistById(id);
    if (!checklist) throw new Error('Checklist não encontrado.');
    if (checklist.status === 'em_andamento') return checklist;

    updateRecord(SHEETS.checklists, id, {
      status: 'em_andamento',
      completedAt: '',
      updatedAt: nowIso(),
    });

    logHistory(actorName(payload.actor), 'checklist.reopened', 'checklist', id, checklist.title, {});

    return getChecklistById(id);
  });
}

function deleteChecklist(payload) {
  return withLock(function () {
    var id = toText(payload.id);
    var checklist = getChecklistById(id);
    if (!checklist) throw new Error('Checklist não encontrado.');

    deleteWhere(SHEETS.checklists, function (row) {
      return toText(row.id) === id;
    });
    deleteWhere(SHEETS.checklistItems, function (row) {
      return toText(row.checklistId) === id;
    });

    logHistory(actorName(payload.actor), 'checklist.deleted', 'checklist', id, checklist.title, {
      templateName: checklist.templateName,
    });

    return { id: id };
  });
}

/* ------------------------------------------------------------------ */
/* Histórico                                                           */
/* ------------------------------------------------------------------ */

function listHistory(limit) {
  var parsedLimit = Math.max(1, Math.min(1000, toNumber(limit, 300)));
  return readObjects(SHEETS.history)
    .map(rowToHistory)
    .sort(sortByTimestampDesc)
    .slice(0, parsedLimit);
}
