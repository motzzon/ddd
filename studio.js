
let studioVersion = 'v2';
let selectedFile = null;

const studioInputs = [
  'studioName',
  'studioAvatar',
  'studioColor',
  'studioTitle',
  'studioText',
  'studioImage',
  'studioFooter'
];

function fillStudioChannels(){
  if(!G)return;

  const field = $('#studioChannel');
  const current = field.value;

  field.innerHTML = G.text.map(c =>
    opt(c.id, '# ' + chName(c), current === c.id)
  ).join('');
}

function chooseVersion(v){
  studioVersion = v;

  $('#v1btn').classList.toggle('chosen',v==='v1');
  $('#v2btn').classList.toggle('chosen',v==='v2');

  studioPreview();
}

function studioColorSet(c){
  $('#studioColor').value=c;
  studioPreview();
}

function safeImage(value){
  try{
    const u=new URL(value);

    return u.protocol==='https:' &&
      !u.username && !u.password ? u.href : '';
  }catch{
    return '';
  }
}

function studioPreview(){
  const name=$('#studioName').value.trim()||'Объявления';
  const text=$('#studioText').value;

  $('#previewName').textContent=name;

  $('#previewTitle').textContent =
    $('#studioTitle').value;

  $('#previewText').innerHTML=esc(text)
    .replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>')
    .replace(/__([^_\n]+)__/g,'<u>$1</u>')
    .replace(/~~([^~\n]+)~~/g,'<s>$1</s>')
    .replace(/`([^`\n]+)`/g,'<code>$1</code>')
    .replace(/\*([^*\n]+)\*/g,'<i>$1</i>');

  $('#previewFooter').textContent =
    $('#studioFooter').value;

  $('#previewContainer').style.borderLeftColor =
    $('#studioColor').value;

  $('#previewContainer').classList.toggle(
    'v2',studioVersion==='v2'
  );

  $('#studioLength').textContent=text.length+' / 3500';

  const image=safeImage($('#studioImage').value);
  const pic=$('#previewImage');

  if(image){
    pic.src=image;
    pic.classList.remove('hidden');
    pic.onerror=()=>pic.classList.add('hidden');
  }else{
    pic.removeAttribute('src');
    pic.classList.add('hidden');
  }

  const avatar=safeImage($('#studioAvatar').value);
  const box=$('#previewAvatar');

  box.replaceChildren();

  if(avatar){
    const img=document.createElement('img');

    img.referrerPolicy='no-referrer';
    img.alt='';
    img.onerror=()=>box.textContent=name[0];
    img.src=avatar;

    box.appendChild(img);
  }else{
    box.textContent=name[0];
  }
}

function studioFormat(marker){
  const field=$('#studioText');

  const a=field.selectionStart;
  const b=field.selectionEnd;

  const selection=field.value.slice(a,b)||'текст';

  const replacement=marker+selection+marker;

  if(field.value.length-(b-a)+replacement.length>3500){
    return toast('Достигнут лимит символов',false);
  }

  field.setRangeText(replacement,a,b,'end');
  field.focus();

  studioPreview();
}

function studioSave(){
  const data={version:studioVersion,fields:{}};

  for(const id of studioInputs){
    data.fields[id]=$('#'+id).value;
  }

  localStorage.setItem(
    'panelStudioV2',
    JSON.stringify(data)
  );

  toast('Черновик сохранён на этом устройстве');
}

function studioLoad(){
  try{
    const data=JSON.parse(
      localStorage.getItem('panelStudioV2')||'null'
    );

    if(!data)return;

    for(const id of studioInputs){
      if(typeof data.fields?.[id]==='string'){
        $('#'+id).value=data.fields[id];
      }
    }

    chooseVersion(data.version==='v1'?'v1':'v2');
  }catch{}
}

function studioClear(){
  if(!confirm('Очистить редактор и черновик?'))return;

  for(const id of studioInputs){
    $('#'+id).value=id==='studioColor'?'#7864ff':'';
  }

  localStorage.removeItem('panelStudioV2');
  $('#studioResult').replaceChildren();

  chooseVersion('v2');
}

function studioTemplate(i){
  const templates=[
    [
      '📢 Важное объявление',
      '**Уважаемые участники!**\n\nНа сервере появились новые изменения.\n\nСпасибо, что остаётесь с нами!',
      '#5865f2',
      'Администрация сервера'
    ],
    [
      '📜 Правила сервера',
      '**1.** Уважайте других участников.\n\n**2.** Не размещайте спам.\n\n**3.** Соблюдайте правила Discord.',
      '#22c55e',
      'Приятного общения!'
    ],
    [
      '🎉 Мероприятие',
      '**Приглашаем всех желающих!**\n\n📅 Дата: укажите дату\n🕒 Время: 19:00 МСК\n🎧 Канал: General',
      '#a855f7',
      'Команда организаторов'
    ],
    [
      '⚠️ Предупреждение',
      '**Обратите внимание!**\n\nПожалуйста, ознакомьтесь с актуальными правилами сервера.',
      '#ef4444',
      'Команда модерации'
    ]
  ];

  const t=templates[i];

  $('#studioTitle').value=t[0];
  $('#studioText').value=t[1];
  $('#studioColor').value=t[2];
  $('#studioFooter').value=t[3];

  studioPreview();
}

async function studioSend(){
  if(window.canAct && !canAct('studio.send')){
    toast('Нет доступа к отправке вебхуков',false);
    return;
  }
  await run(async()=>{
    const button=$('#studioSendButton');

    const data={
      guild_id:gid,
      channel_id:$('#studioChannel').value,
      version:studioVersion,
      username:$('#studioName').value,
      avatar:$('#studioAvatar').value.trim(),
      title:$('#studioTitle').value,
      text:$('#studioText').value,
      color:$('#studioColor').value,
      image:$('#studioImage').value.trim(),
      footer:$('#studioFooter').value
    };

    if(!data.channel_id){
      throw new Error('Выберите канал');
    }

    if(!data.title.trim()&&!data.text.trim()&&!data.image){
      throw new Error('Добавьте текст или картинку');
    }

    for(const image of [data.image,data.avatar]){
      if(image&&!safeImage(image)){
        throw new Error('Проверьте ссылки на изображения');
      }
    }

    button.disabled=true;
    button.textContent='Отправка…';

    try{
      const r=await cmd('studio_webhook',data);

      toast(r.message);

      const link=safeImage(r.url);

      $('#studioResult').replaceChildren();

      if(link&&new URL(link).hostname==='discord.com'){
        const a=document.createElement('a');

        a.href=link;
        a.target='_blank';
        a.rel='noopener noreferrer';
        a.textContent='Открыть сообщение в Discord ↗';

        $('#studioResult').appendChild(a);
      }
    }finally{
      button.disabled=false;
      button.textContent='📨 Отправить';
    }
  });
}

studioInputs.forEach(id=>{
  $('#'+id).addEventListener('input',studioPreview);
});

studioLoad();
studioPreview();


// MUSIC

function updateMusicUI(){
  if(!S)return;

  const m=S.music||{};

  const labels={
    idle:'ОЖИДАНИЕ',
    loading:'ЗАГРУЗКА',
    playing:'ВОСПРОИЗВЕДЕНИЕ',
    paused:'ПАУЗА',
    error:'ОШИБКА'
  };

  const state=m.state||'idle';

  $('#musicStatus').textContent=
    labels[state]||'ОЖИДАНИЕ';

  $('#musicStatus').className=
    'player-status '+state;

  $('#musicAlbum').classList.toggle(
    'playing',state==='playing'
  );

  $('#musicName').textContent=
    m.title||'Музыка не воспроизводится';

  $('#musicChannel').textContent=
    '🔊 '+(
      S.voice?.current||
      S.voice?.channel_name||
      'Не подключён'
    )+(m.source?' · '+m.source:'');

  if(document.activeElement!==$('#musicVolume')){
    $('#musicVolume').value=m.volume??70;
    $('#volumeText').textContent=(m.volume??70)+'%';
  }

  $('#musicError').textContent=m.error||'';

  $('#musicError').classList.toggle(
    'hidden',!m.error
  );
}

function checkPlayer(){
  if(!gid){
    throw new Error('Выберите сервер');
  }

  if(!S?.music){
    throw new Error('Обновите и перезапустите бота');
  }

  if(S.voice?.guild_id&&S.voice.guild_id!==gid){
    throw new Error('Бот находится в войсе другого сервера');
  }
}

async function playLink(enqueue=false){
  if(window.canAct && !canAct(enqueue?'music.queue':'music.play')){
    toast('Нет доступа к этому действию',false);
    return;
  }
  await run(async()=>{
    checkPlayer();

    const url=$('#musicLink').value.trim();

    if(!url){
      throw new Error('Вставьте ссылку');
    }

    const u=new URL(url);

    const hosts=[
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
      'youtu.be',
      'soundcloud.com',
      'www.soundcloud.com'
    ];

    if(u.protocol!=='https:'||!hosts.includes(u.hostname)){
      throw new Error('Поддерживаются YouTube и SoundCloud');
    }

    const button=enqueue
      ?$('#v4AddLink')
      :$('#musicLinkButton');

    button.disabled=true;
    button.textContent='Загрузка…';

    try{
      const r=await cmd('studio_play',{
        guild_id:gid,url,enqueue:Boolean(enqueue)
      });

      toast(r.message);

      if(!enqueue){
        $('#musicStatus').textContent='ЗАГРУЗКА';
      }

      setTimeout(pollStatus,1500);
    }finally{
      button.disabled=false;
      button.textContent=enqueue
        ?'＋ Добавить ссылку в очередь'
        :'▶ Воспроизвести';
    }
  });
}

async function musicAction(action,extra={}){
  if(window.canAct && !canAct('music.control')){
    toast('Нет доступа к управлению музыкой',false);
    return;
  }
  await run(async()=>{
    const r=await cmd('studio_control',{
      action,...extra
    });

    toast(r.message);
    await loadStatus();
  });
}

$('#musicVolume').oninput=e=>{
  $('#volumeText').textContent=e.target.value+'%';
};

$('#musicVolume').onchange=e=>{
  musicAction('volume',{
    volume:Number(e.target.value)
  });
};

$('#musicLink').onkeydown=e=>{
  if(e.key==='Enter')playLink();
};

const musicTypes={
  mp3:'audio/mpeg',
  mp4:'video/mp4',
  wav:'audio/wav',
  ogg:'audio/ogg',
  flac:'audio/flac',
  aac:'audio/aac',
  m4a:'audio/mp4',
  webm:'video/webm',
  mov:'video/quicktime',
  mkv:'video/x-matroska'
};

function selectAudio(file){
  selectedFile=null;
  $('#musicFileName').textContent='';

  if(!file)return;

  const ext=file.name.split('.').pop().toLowerCase();

  if(!Object.hasOwn(musicTypes,ext)){
    return toast('Неподдерживаемый формат',false);
  }

  if(!file.size||file.size>50*1024*1024){
    return toast('Допустим файл до 50 МиБ',false);
  }

  selectedFile=file;

  $('#musicFileName').textContent=
    '📁 '+file.name+' · '+
    (file.size/1024/1024).toFixed(2)+' МиБ';
}

$('#musicFile').onchange=e=>{
  selectAudio(e.target.files[0]);
};

const dropZone=$('#musicDrop');

dropZone.ondragover=e=>{
  e.preventDefault();
  dropZone.classList.add('drag');
};

dropZone.ondragleave=()=>{
  dropZone.classList.remove('drag');
};

dropZone.ondrop=e=>{
  e.preventDefault();
  dropZone.classList.remove('drag');
  selectAudio(e.dataTransfer.files[0]);
};

async function playFile(enqueue=false){
  if(window.canAct && !canAct(enqueue?'music.queue':'music.play')){
    toast('Нет доступа к этому действию',false);
    return;
  }
  await run(async()=>{
    checkPlayer();

    const file=selectedFile;
    const server=gid;

    if(!file){
      throw new Error('Выберите аудио или видео');
    }

    const ext=file.name.split('.').pop().toLowerCase();

    const {data,error}=await sb.auth.getUser();

    if(error||!data.user){
      throw new Error('Войдите в панель заново');
    }

    const path=
      data.user.id+'/'+crypto.randomUUID()+'.'+ext;

    const button=enqueue
      ?$('#v4AddFile')
      :$('#musicUploadButton');

    button.disabled=true;
    button.textContent='Загрузка…';

    $('#uploadMessage').textContent=
      'Файл передаётся в хранилище…';

    try{
      const result=await sb.storage
        .from('bot-music')
        .upload(path,file,{
          contentType:musicTypes[ext],
          upsert:false,
          cacheControl:'0'
        });

      if(result.error){
        throw new Error(result.error.message);
      }

      $('#uploadMessage').textContent=
        'Ожидание ответа бота…';

      const r=await cmd('studio_play',{
        guild_id:server,
        enqueue:Boolean(enqueue),
        path,
        name:file.name.slice(0,200)
      });

      toast(r.message);

      $('#uploadMessage').textContent=
        'Файл передан боту';

      if(selectedFile===file){
        selectedFile=null;
        $('#musicFile').value='';
        $('#musicFileName').textContent='';
      }

      setTimeout(pollStatus,1500);

    }catch(e){
      $('#uploadMessage').textContent=
        'Не удалось подтвердить воспроизведение';
      throw e;

    }finally{
      button.disabled=false;
      button.textContent=enqueue
        ?'＋ Загрузить файл в очередь'
        :'☁ Загрузить и воспроизвести';
    }
  });
}

if(S)updateMusicUI();
if(G)fillStudioChannels();
