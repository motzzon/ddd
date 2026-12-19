
'use strict';

(() => {

    const el = id => document.getElementById(id);

    // =======================================================
    // AURORA — СВЕЧЕНИЕ ЗА КУРСОРОМ
    // =======================================================

    const reducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
    );

    const finePointer = window.matchMedia(
        '(pointer: fine)'
    );

    if (
        !reducedMotion.matches &&
        finePointer.matches
    ) {

        const cursor = document.createElement('div');

        cursor.className = 'v3-cursor';
        cursor.setAttribute('aria-hidden', 'true');

        document.body.prepend(cursor);

        let targetX = innerWidth / 2;
        let targetY = innerHeight / 2;

        let currentX = targetX;
        let currentY = targetY;

        let frame = 0;

        function animateCursor() {

            currentX += (targetX - currentX) * 0.115;
            currentY += (targetY - currentY) * 0.115;

            cursor.style.transform =
                `translate3d(${currentX - 325}px,` +
                `${currentY - 325}px,0)`;

            if (
                Math.abs(currentX - targetX) > 0.2 ||
                Math.abs(currentY - targetY) > 0.2
            ) {

                frame = requestAnimationFrame(
                    animateCursor
                );

            } else {

                frame = 0;

            }
        }

        document.addEventListener(
            'pointermove',
            event => {

                if (event.pointerType === 'touch') {
                    return;
                }

                targetX = event.clientX;
                targetY = event.clientY;

                cursor.classList.add('visible');

                if (!frame) {
                    frame = requestAnimationFrame(
                        animateCursor
                    );
                }

                const card = event.target.closest?.(
                    '.card'
                );

                if (card) {

                    const bounds =
                        card.getBoundingClientRect();

                    card.style.setProperty(
                        '--mx',
                        (event.clientX - bounds.left) + 'px'
                    );

                    card.style.setProperty(
                        '--my',
                        (event.clientY - bounds.top) + 'px'
                    );

                }
            },
            {passive:true}
        );

        document.documentElement.addEventListener(
            'pointerleave',
            () => cursor.classList.remove('visible')
        );
    }

    // =======================================================
    // ЗАГОЛОВКИ СТРАНИЦ
    // =======================================================

    const pageTitles = {

        status: [
            'SYSTEM / OVERVIEW',
            'Обзор системы',
            'Состояние бота и подключённых серверов'
        ],

        voice: [
            'VOICE / SETTINGS',
            'Голосовой канал',
            'Управление подключением и микрофоном'
        ],

        logs: [
            'SERVER / ROUTING',
            'Каналы логов',
            'Настройка каналов для журналов Discord'
        ],

        send: [
            'SERVER / MESSAGES',
            'Сообщения',
            'Отправка сообщений на выбранный сервер'
        ],

        mod: [
            'SERVER / MEMBERS',
            'Модерация',
            'Участники, роли и действия администрации'
        ],

        console: [
            'SYSTEM / OUTPUT',
            'Консоль',
            'Журнал работы и диагностики бота'
        ]

    };

    for (const [key, values] of Object.entries(pageTitles)) {

        const tab = el('tab-' + key);

        if (!tab) continue;

        const title = document.createElement('div');

        title.className = 'v2-title';

        const left = document.createElement('div');

        const small = document.createElement('small');
        const heading = document.createElement('h1');
        const description = document.createElement('p');

        small.textContent = values[0];
        heading.textContent = values[1];
        description.textContent = values[2];

        left.append(
            small,
            heading,
            description
        );

        const version = document.createElement('span');

        version.textContent = 'ASTRA V5';

        title.append(left, version);

        tab.prepend(title);
    }

    // =======================================================
    // ЖУРНАЛ СОБЫТИЙ
    // =======================================================

    const categories = {

        voice_join_leave: 'Входы и выходы',
        voice_moves: 'Голосовые перемещения',
        message_changes: 'Сообщения',
        mod_actions: 'Администрирование',
        other: 'Другое'

    };

    const PAGE_SIZE = 50;

    let events = [];

    let eventServer = null;
    let requestVersion = 0;
    let loading = false;
    let searchTimer = null;
    let hasMore = false;

    function tabVisible() {

        return (
            !el('app').classList.contains('hidden') &&
            el('tab-events').classList.contains('active')
        );
    }

    function clearEvents() {

        requestVersion++;

        events = [];
        eventServer = null;
        loading = false;
        hasMore = false;

        el('eventList').replaceChildren();
        el('eventTotal').textContent = '—';
        el('eventLoaded').textContent = '0';
        el('eventInfo').textContent = '';

        el('eventMore').classList.add('hidden');
    }

    function eventText(row) {

        return [
            row.title,
            new Date(row.created_at).toLocaleString('ru-RU'),
            row.body
        ].join('\n');
    }


    function readableEvent(row) {

        let text=String(row.body||"");

        const members=new Map(
            (typeof G !== "undefined" && G?.members || [])
            .map(member=>[
                String(member.id),
                member.display||member.name
            ])
        );

        const channels=new Map(
            [
                ...(typeof G !== "undefined" && G?.text || []),
                ...(typeof G !== "undefined" && G?.voice || [])
            ].map(channel=>[
                String(channel.id),
                channel.name
            ])
        );

        text=text.replace(
            /<@!?(\d+)>\s*\*\*([^*\n]+)\*\*\s*\(`\d+`\)/g,
            (_,id,name)=>members.get(id)||name
        );

        text=text.replace(
            /<#(\d+)>\s*\*\*#?([^*\n]+)\*\*\s*\(`\d+`\)/g,
            (_,id,name)=>"«"+(channels.get(id)||name)+"»"
        );

        text=text.replace(
            /<@&(\d+)>\s*\*\*([^*\n]+)\*\*/g,
            (_,id,name)=>name
        );

        text=text.replace(
            /<@!?(\d+)>/g,
            (_,id)=>members.get(id)||"Участник"
        );

        text=text.replace(
            /<#(\d+)>/g,
            (_,id)=>"«"+(channels.get(id)||"Канал")+"»"
        );

        text=text.replace(
            /<@&(\d+)>/g,
            "Роль"
        );

        text=text
            .replace(/\*\*/g,"")
            .replace(/\(`\d{15,22}`\)/g,"")
            .replace(/\s+\(\d{15,22}\)/g,"")
            .replace(/^Сервер:.*$/gm,"")
            .replace(/^Ссылка:\s*\[перейти\]\([^\n]*\)$/gm,"")
            .replace(/^Вложения:\s*—\s*$/gm,"")
            .replace(/^Автор:\s*/gm,"")
            .replace(/^Пользователь:\s*/gm,"")
            .replace(/\n{3,}/g,"\n\n")
            .trim();

        if(
            row.category==="voice_join_leave"
        ){
            text=text.split("\n")[0];
        }

        if(
            row.category==="voice_moves"
            &&text.includes("Был:")
            &&text.includes("Стал:")
        ){

            const lines=text.split("\n");

            const who=lines[0].replace(
                /\s*перекинут:\s*$/i,""
            );

            const before=lines.find(
                line=>line.startsWith("Был:")
            );

            const after=lines.find(
                line=>line.startsWith("Стал:")
            );

            if(before&&after){

                const rest=lines.filter(line=>
                    line.startsWith("Кто:")
                    ||line.startsWith("Причина:")
                ).filter(line=>
                    !line.includes("не определён")
                    &&!line.endsWith("—")
                );

                text=[
                    who,
                    before.slice(4).trim()
                    +" → "+
                    after.slice(5).trim(),
                    ...rest
                ].join("\n");
            }
        }

        return text;
    }

    function renderEvents() {

        const container = el('eventList');

        const opened = new Set(
            Array.from(
                container.querySelectorAll(
                    'details[open]'
                )
            ).map(node => node.dataset.id)
        );

        const fragment = document.createDocumentFragment();

        if (!events.length) {

            const empty = document.createElement('div');

            empty.className = 'v3-empty';

            empty.textContent =
                'Событий пока нет или фильтры ничего не нашли.';

            fragment.appendChild(empty);
        }

        for (const row of events) {

            const details = document.createElement('details');

            details.className = 'card v3-event';
            details.dataset.id = String(row.id);

            details.open = opened.has(String(row.id));

            const number = Number(row.color);

            const color = Number.isInteger(number)
                && number >= 0
                && number <= 16777215
                ? '#' + number.toString(16).padStart(6, '0')
                : '#896aff';

            details.style.setProperty(
                '--event-color',
                color
            );

            const summary = document.createElement('summary');

            const top = document.createElement('div');

            top.className = 'v3-event-top';

            const title = document.createElement('div');

            title.className = 'v3-event-title';
            title.textContent = row.title;

            const time = document.createElement('time');

            time.className = 'v3-event-time';

            time.dateTime = row.created_at;

            time.textContent = new Date(
                row.created_at
            ).toLocaleString('ru-RU');

            top.append(title, time);

            const bottom = document.createElement('div');

            bottom.className = 'v3-event-bottom';

            const category = document.createElement('span');

            category.className = 'v3-category';

            category.textContent =
                categories[row.category] || row.category;

            const id = document.createElement('span');

            id.className = 'sub';
            id.textContent = '#' + row.id;

            const hint = document.createElement('span');

            hint.className = 'sub';
            hint.textContent = 'Нажмите для просмотра';

            bottom.append(category, id, hint);

            const preview = document.createElement('div');

            preview.className = 'v3-event-preview';

            preview.textContent = readableEvent(row).slice(0, 240);

            summary.append(top, bottom, preview);

            const body = document.createElement('pre');

            body.className = 'v3-event-body';
            body.textContent = readableEvent(row);

            const copy = document.createElement('button');

            copy.className = 'btn gray';
            copy.textContent = 'Скопировать запись';

            copy.addEventListener('click', async () => {

                try {

                    await navigator.clipboard.writeText(
                        eventText(row)
                    );

                    toast('Запись скопирована');

                } catch {

                    toast(
                        'Браузер не разрешил копирование',
                        false
                    );

                }
            });

            const technical = document.createElement("details");

            technical.className = "v4-technical";

            const technicalTitle = document.createElement("summary");

            technicalTitle.textContent = "Технические данные";

            const raw = document.createElement("pre");

            raw.textContent = row.body;

            technical.append(technicalTitle, raw);

            details.append(summary, body, technical, copy);

            fragment.appendChild(details);
        }

        container.replaceChildren(fragment);

        el('eventLoaded').textContent = String(
            events.length
        );

        el('eventMore').classList.toggle(
            'hidden',
            !hasMore
        );
    }

    function applyFilters(query) {

        if (!el("v4ShowVoice").checked) {

            query = query.not(
                "title",
                "ilike",
                "%Голосовое состояние%"
            );

        }

        const search = el('eventSearch').value.trim();

        const category = el('eventCategory').value;

        const from = el('eventFrom').value;
        const to = el('eventTo').value;

        if (from && to && from > to) {
            throw new Error(
                'Начальная дата позже конечной'
            );
        }

        if (category) {

            query = query.eq(
                'category',
                category
            );

        }

        if (search) {

            const safe = search
                .replace(/\\/g, '\\\\')
                .replace(/%/g, '\\%')
                .replace(/_/g, '\\_')
                .replace(/\*/g, ' ');

            if (safe.trim()) {

                query = query.ilike(
                    'search_text',
                    '%' + safe + '%'
                );

            }
        }

        if (from) {

            const date = new Date(
                from + 'T00:00:00'
            );

            query = query.gte(
                'created_at',
                date.toISOString()
            );
        }

        if (to) {

            const date = new Date(
                to + 'T00:00:00'
            );

            date.setDate(date.getDate() + 1);

            query = query.lt(
                'created_at',
                date.toISOString()
            );
        }

        return query;
    }

    async function loadEvents(
        append = false,
        silent = false
    ) {

        if (!sb || !gid || !tabVisible()) {
            return;
        }

        if (loading && (append || silent)) {
            return;
        }

        if (eventServer !== String(gid)) {
            clearEvents();
        }

        const version = ++requestVersion;
        const server = String(gid);

        eventServer = server;

        loading = true;

        el('eventMore').disabled = true;

        if (!silent) {

            el('eventInfo').textContent =
                'Загрузка событий…';

        }

        try {

            let query = sb
                .from('bot_event_logs')
                .select(
                    'id,guild_id,category,title,' +
                    'body,color,created_at',
                    {count:'exact'}
                )
                .eq('guild_id', server);

            query = applyFilters(query);

            if (append && events.length) {

                query = query.lt(
                    'id',
                    events[events.length - 1].id
                );

            }

            const limit = silent
                ? Math.max(
                    PAGE_SIZE,
                    Math.min(events.length, 500)
                )
                : PAGE_SIZE;

            const {
                data,
                count,
                error
            } = await query
                .order('id', {ascending:false})
                .limit(limit);

            if (
                version !== requestVersion ||
                String(gid) !== server ||
                !tabVisible()
            ) {
                return;
            }

            if (error) {
                throw new Error(error.message);
            }

            const rows = data || [];

            if (append) {

                const existing = new Set(
                    events.map(item => String(item.id))
                );

                events.push(
                    ...rows.filter(
                        item => !existing.has(String(item.id))
                    )
                );

            } else {

                events = rows;

            }

            if (!append) {

                el('eventTotal').textContent =
                    String(count ?? events.length);

            }

            hasMore = rows.length >= limit;

            if (
                !append &&
                count !== null &&
                count <= events.length
            ) {
                hasMore = false;
            }

            renderEvents();

            el('eventInfo').textContent =
                'Обновлено: ' +
                new Date().toLocaleTimeString('ru-RU') +
                ' · Время отображается в вашем часовом поясе';

        } catch (error) {

            if (version !== requestVersion) return;

            el('eventInfo').textContent =
                'Ошибка: ' + error.message;

            if (!silent) {

                toast(
                    'Не удалось загрузить логи: ' +
                    error.message,
                    false
                );

            }

        } finally {

            if (version === requestVersion) {

                loading = false;
                el('eventMore').disabled = false;

            }
        }
    }

    el("v4ShowVoice").addEventListener(
        "change",
        () => {
            clearEvents();
            loadEvents();
        }
    );

    el('eventRefresh').onclick = () => {
        loadEvents();
    };

    el('eventMore').onclick = () => {
        loadEvents(true);
    };

    el('eventReset').onclick = () => {
        el("v4ShowVoice").checked = false;

        for (const id of [
            'eventSearch',
            'eventCategory',
            'eventFrom',
            'eventTo'
        ]) {
            el(id).value = '';
        }

        loadEvents();
    };

    el('eventSearch').addEventListener(
        'input',
        () => {

            clearTimeout(searchTimer);

            searchTimer = setTimeout(
                () => loadEvents(),
                450
            );
        }
    );

    for (const id of [
        'eventCategory',
        'eventFrom',
        'eventTo'
    ]) {

        el(id).addEventListener(
            'change',
            () => loadEvents()
        );

    }

    el('eventExport').onclick = () => {

        if (window.canAct && !canAct('events.export')) {

            toast('Нет доступа к экспорту', false);

            return;
        }

        if (!events.length) {

            toast(
                'Нет загруженных записей',
                false
            );

            return;
        }

        const blob = new Blob(
            [JSON.stringify(events, null, 2)],
            {type:'application/json;charset=utf-8'}
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');

        link.href = url;

        link.download =
            'ASTRA_LOGS_' +
            String(gid) + '_' +
            new Date().toISOString().slice(0, 10) +
            '.json';

        link.click();

        setTimeout(
            () => URL.revokeObjectURL(url),
            1000
        );

        toast('Журнал экспортирован');
    };

    document.querySelector(
        '#nav [data-tab="events"]'
    ).addEventListener('click', () => {

        setTimeout(
            () => loadEvents(),
            0
        );

    });

    el('guildSel').addEventListener('change', () => {

        clearEvents();

        setTimeout(
            () => loadEvents(),
            0
        );

    });

    const appObserver = new MutationObserver(() => {

        if (el('app').classList.contains('hidden')) {

            clearEvents();

        }
    });

    appObserver.observe(
        el('app'),
        {
            attributes:true,
            attributeFilter:['class']
        }
    );

    setInterval(() => {

        if (
            tabVisible() &&
            gid &&
            String(gid) !== eventServer
        ) {

            clearEvents();
            loadEvents();

            return;
        }

    }, 1500);

    setInterval(() => {

        if (
            tabVisible() &&
            !document.hidden &&
            el('eventAuto').checked &&
            !loading &&
            events.length <= PAGE_SIZE &&
            !el('eventList').querySelector('details[open]')
        ) {

            loadEvents(false, true);

        }

    }, 10000);

    // =======================================================
    // МУЗЫКА — ДИАГНОСТИКА
    // =======================================================

    el('v3SoundTest').onclick = async () => {

        if (window.canAct && !canAct('music.play')) {

            toast('Нет доступа к проверке звука', false);

            return;
        }

        await run(async () => {

            checkPlayer();

            const button = el('v3SoundTest');

            if (
                S?.music?.state === 'playing' ||
                S?.music?.state === 'paused'
            ) {

                if (!confirm(
                    'Остановить текущую музыку и проверить звук?'
                )) {
                    return;
                }
            }

            button.disabled = true;

            button.textContent =
                'Подготовка сигнала…';

            try {

                await cmd(
                    'studio_test',
                    {guild_id:gid},
                    45000
                );

                toast(
                    'Тест запущен. Слушайте голосовой канал.'
                );

                setTimeout(pollStatus, 1000);
                setTimeout(pollStatus, 4000);
                setTimeout(pollStatus, 7500);

            } finally {

                button.disabled = false;

                button.textContent =
                    '🔊 Проверить звук';

            }
        });
    };

    function audioDiagnostic() {

        if (
            !S ||
            !S.music ||
            el('app').classList.contains('hidden')
        ) {
            return;
        }

        const music = S.music;

        const peak = Number(music.peak || 0);

        const frames = Number(music.frames || 0);

        const signal = Number(
            music.signal_frames || 0
        );

        const percent = Math.max(
            0,
            Math.min(
                100,
                Math.round(peak / 32768 * 100)
            )
        );

        el('v3AudioMeter').style.width =
            percent + '%';

        let state = 'Ожидание';

        let information =
            'Для проверки зайдите в голосовой канал бота.';

        if (music.state === 'playing') {

            state = signal > 0
                ? 'Есть сигнал'
                : 'Проверка…';

            information =
                'PCM-кадров: ' + frames +
                ' · Пик: ' + peak +
                ' · Кадров со звуком: ' + signal;

        } else if (music.state === 'paused') {

            state = 'Пауза';

        } else if (music.state === 'loading') {

            state = 'Загрузка';

        } else if (music.state === 'error') {

            state = 'Ошибка';

            information =
                music.error || 'Проверьте консоль';

        } else if (music.diagnostic) {

            state = 'Проверено';

            information = music.diagnostic;

        }

        el('v3AudioState').textContent = state;

        el('v3AudioInfo').textContent =
            information;
    }

    setInterval(audioDiagnostic, 1000);

    audioDiagnostic();

})();
