"use strict";

(() => {

    const el = id => document.getElementById(id);

    function node(tag, text, className){

        const element = document.createElement(tag);

        if(text !== undefined){
            element.textContent = text;
        }

        if(className){
            element.className = className;
        }

        return element;
    }

    function button(text, action, cls="btn gray", perm=null){

        const element = node("button",text,cls);

        element.type="button";

        if(perm)element.dataset.perm=perm;

        element.addEventListener("click",async()=>{

            if(element.disabled)return;

            if(perm && window.canAct && !canAct(perm)){
                if(window.toast)toast("Нет доступа к этому действию",false);
                return;
            }

            element.disabled=true;

            try{
                await run(action);
            }finally{
                element.disabled=false;
            }
        });

        return element;
    }

    function duration(seconds){

        seconds=Math.max(0,Math.floor(Number(seconds)||0));

        const h=Math.floor(seconds/3600);
        const m=Math.floor(seconds%3600/60);
        const s=seconds%60;

        return [h,m,s]
            .map(n=>String(n).padStart(2,"0"))
            .join(":");
    }

    const stations=[
        ["rus","Русское Радио","Русские хиты","#dd415d"],
        ["vanya","Радио Ваня","Популярная музыка","#eb893a"],
        ["new","Новое Радио","Русские новинки","#8459ff"],
        ["europa","Европа Плюс","Мировые хиты","#386cdd"],
        ["dfm","DFM","Dance music","#d3399c"],
        ["disco","Дискач 90-х","Ностальгия","#8354bc"],
        ["record","Radio Record","Электронная музыка","#e77036"],
        ["mix","Russian Mix","Русские ремиксы","#da4968"],
        ["chill","Chill-Out","Спокойный фон","#268d9c"],
        ["deep","Record Deep","Deep house","#4c62b8"]
    ];

    const radioBox=el("v4Stations");

    for(const [id,name,genre,color] of stations){

        const station=button("",async()=>{

            if(window.canAct && !canAct("music.play")){
                toast("Нет доступа к воспроизведению",false);
                return;
            }

            checkPlayer();

            const result=await cmd(
                "studio_radio",
                {
                    guild_id:gid,
                    station:id
                },
                45000
            );

            toast(result.message);

            setTimeout(pollStatus,1000);

        },"v4-station","music.play");

        station.style.setProperty("--radio-color",color);

        station.appendChild(
            node("span","▶","v4-station-icon")
        );

        const title=node("div");

        title.append(
            node("strong",name),
            node("small",genre)
        );

        station.appendChild(title);

        radioBox.appendChild(station);
    }

    async function queueAction(action,extra={}){

        if(window.canAct && !canAct("music.queue")){
            toast("Нет доступа к очереди",false);
            return;
        }

        checkPlayer();

        const result=await cmd(
            "studio_queue",
            {
                guild_id:gid,
                action,
                ...extra
            },
            45000
        );

        toast(result.message);

        await loadStatus();

        setTimeout(pollStatus,1200);
    }

    document.querySelectorAll(
        "[data-v4-action]"
    ).forEach(element=>{

        element.addEventListener("click",()=>{

            run(async()=>{

                if(
                    element.dataset.v4Action==="clear"
                    && !confirm("Очистить всю очередь?")
                )return;

                element.disabled=true;

                try{
                    await queueAction(
                        element.dataset.v4Action
                    );
                }finally{
                    element.disabled=false;
                }

            });
        });

    });

    el("v4SleepApply").onclick=()=>run(
        ()=>queueAction("timer",{
            minutes:Number(el("v4Sleep").value)
        })
    );

    el("v4AddLink").onclick=()=>playLink(true);
    el("v4AddFile").onclick=()=>playFile(true);

    let queueSignature="";

    let lastFrames=0;
    let lastFrameTime=Date.now();

    function renderQueue(){

        if(!S?.music)return;

        const music=S.music;
        const queue=music.queue||[];

        const signature=JSON.stringify(queue);

        if(signature!==queueSignature){

            queueSignature=signature;

            const container=el("v4Queue");
            container.replaceChildren();

            if(!queue.length){
                container.appendChild(
                    node(
                        "div",
                        "Очередь пуста. Добавьте композицию "
                        +"по ссылке или загрузите файл.",
                        "v4-empty"
                    )
                );
            }

            queue.forEach((item,index)=>{

                const row=node("div",undefined,"v4-entry");

                const meta=node(
                    "div",undefined,"v4-entry-main"
                );

                meta.append(
                    node("strong",item.title),
                    node("div",item.kind,"sub")
                );

                row.append(
                    node(
                        "span",
                        String(index+1).padStart(2,"0"),
                        "v4-entry-number"
                    ),
                    meta,
                    button(
                        "✕",
                        ()=>queueAction("remove",{
                            qid:item.id
                        }),
                        "btn gray",
                        "music.queue"
                    )
                );

                container.appendChild(row);
            });

            el("v4QueueCount").textContent=
                queue.length+" / 30";

            if(window.applyPermissions)applyPermissions();
        }

        el("v4Repeat").classList.toggle(
            "enabled",
            Boolean(music.repeat)
        );

        const seconds=Number(music.elapsed||0);

        if(seconds!==lastFrames){
            lastFrames=seconds;
            lastFrameTime=Date.now();
        }

        const estimated=music.state==="playing"
            ? Math.min(
                10,
                Math.floor((Date.now()-lastFrameTime)/1000)
            )
            :0;

        el("v4Elapsed").textContent=
            music.state==="playing"||music.state==="paused"
            ? (music.radio?"● ЭФИР · ":"")
                +duration(seconds+estimated)
            :"";

        el("v4SleepState").textContent=
            music.sleep_until
            ?"Осталось: "+duration(
                music.sleep_until-Date.now()/1000
            )
            :"Таймер отключён";

        const previous=music.last_error||"";

        el("v4LastError").textContent=previous;

        el("v4LastError").classList.toggle(
            "hidden",
            !previous||music.state==="error"
        );
    }

    let archiveVersion=0;
    let archiveServer=null;
    let currentAudioURL=null;
    let savedAt=null;

    function releasePlayer(){

        const player=el("v4AudioPlayer");

        player.pause();
        player.removeAttribute("src");
        player.load();

        if(currentAudioURL){
            URL.revokeObjectURL(currentAudioURL);
            currentAudioURL=null;
        }

        el("v4RecPlayer").classList.add("hidden");
        el("v4Timeline").replaceChildren();
    }

    async function archiveCredentials(){

        const {data,error}=await sb.auth.getUser();

        if(error||!data.user){
            throw new Error("Войдите в панель заново");
        }

        if(!gid){
            throw new Error("Не выбран сервер");
        }

        return data.user.id+"/"+gid;
    }

    async function downloadFile(path){

        const {data,error}=await sb.storage
            .from("astra-recordings")
            .download(path);

        if(error)throw new Error(error.message);

        return data;
    }

    async function playRecording(path){

        const version=archiveVersion;

        const blob=await downloadFile(path);

        if(version!==archiveVersion)return;

        releasePlayer();

        currentAudioURL=URL.createObjectURL(blob);

        const player=el("v4AudioPlayer");

        player.src=currentAudioURL;

        el("v4RecPlayer").classList.remove("hidden");

        await player.play().catch(()=>{});

        const timeline=el("v4Timeline");

        try{

            const metadata=await downloadFile(
                path.replace(/\.m4a$/,".json")
            );

            const information=JSON.parse(
                await metadata.text()
            );

            if(version!==archiveVersion)return;

            for(const item of information.timeline||[]){

                const mark=node("button");

                mark.append(
                    node(
                        "span",
                        duration(item.time),
                        "v4-time"
                    ),
                    node("span",item.name)
                );

                mark.onclick=()=>{
                    player.currentTime=Number(item.time)||0;
                    player.play().catch(()=>{});
                };

                timeline.appendChild(mark);
            }

            if(!timeline.children.length){
                timeline.textContent="Нет отметок говорящих";
            }

        }catch{

            timeline.textContent=
                "Для записи нет доступных отметок";
        }
    }

    async function refreshArchive(){

        if(
            !gid||!sb||
            el("app").classList.contains("hidden")
        )return;

        const version=++archiveVersion;

        const currentServer=String(gid);

        const list=el("v4RecList");

        list.replaceChildren(
            node("div","Загружаю архив…","v4-empty")
        );

        const prefix=await archiveCredentials();

        const {data,error}=await sb.storage
            .from("astra-recordings")
            .list(prefix,{
                limit:1000,
                sortBy:{
                    column:"name",
                    order:"desc"
                }
            });

        if(
            version!==archiveVersion
            ||currentServer!==String(gid)
        )return;

        archiveServer=currentServer;

        if(error){

            list.replaceChildren(
                node("div",error.message,"v4-empty")
            );

            return;
        }

        list.replaceChildren();

        const files=(data||[]).filter(
            file=>/^\d+_[a-f0-9]+\.m4a$/.test(file.name)
        );

        if(!files.length){

            list.appendChild(
                node(
                    "div",
                    "У вас пока нет сохранённых записей.",
                    "v4-empty"
                )
            );
        }

        for(const file of files){

            const row=node("div",undefined,"v4-entry");

            const path=prefix+"/"+file.name;

            const timestamp=Number(
                file.name.split("_")[0]
            )*1000;

            const title=new Date(
                timestamp
            ).toLocaleString("ru-RU");

            const size=(
                Number(file.metadata?.size||0)
                /1024/1024
            ).toFixed(2);

            const main=node(
                "div",undefined,"v4-entry-main"
            );

            main.append(
                node("strong",title),
                node("div",size+" МиБ · M4A","sub")
            );

            row.append(
                main,

                button("▶",()=>playRecording(path)),

                button("↓",async()=>{

                    const blob=await downloadFile(path);
                    const url=URL.createObjectURL(blob);
                    const link=node("a");

                    link.href=url;
                    link.download="ASTRA_"+file.name;

                    link.click();

                    setTimeout(
                        ()=>URL.revokeObjectURL(url),
                        5000
                    );

                }),

                button("✕",async()=>{

                    if(!confirm(
                        "Удалить запись "+title+"?"
                    ))return;

                    const {error}=await sb.storage
                        .from("astra-recordings")
                        .remove([
                            path,
                            path.replace(/\.m4a$/,".json")
                        ]);

                    if(error)throw new Error(error.message);

                    releasePlayer();

                    toast("Запись удалена");

                    await refreshArchive();

                },"btn red")
            );

            list.appendChild(row);
        }
    }

    async function recordCommand(start){

        if(window.canAct && !canAct(start?"record.start":"record.stop")){
            toast("Нет доступа к записи",false);
            return;
        }

        checkPlayer();

        const result=await cmd(
            start?"record_start":"record_stop",
            {
                guild_id:gid,
                minutes:Number(el("v4RecMinutes").value)
            },
            45000
        );

        toast(result.message);

        setTimeout(pollStatus,1000);
        setTimeout(pollStatus,3500);
    }

    el("v4RecStart").onclick=()=>run(
        ()=>recordCommand(true)
    );

    el("v4RecStop").onclick=()=>run(
        ()=>recordCommand(false)
    );

    el("v4RecRefresh").onclick=()=>run(refreshArchive);

    function renderRecord(){

        const recording=S?.recording;

        if(!recording){

            el("v4RecState").textContent=
                "Требуется бот V5";

            el("v4RecStart").disabled=true;
            el("v4RecStop").disabled=true;

            return;
        }

        const states={
            idle:"Ожидание",
            starting:"Запуск…",
            consent:"Ожидание согласия",
            recording:"● ИДЁТ ЗАПИСЬ",
            saving:"Сохранение",
            error:"Ошибка"
        };

        const active=[
            "starting","consent","recording","saving"
        ].includes(recording.state);

        el("v4RecState").textContent=
            states[recording.state]||"Ожидание";

        el("v4RecMessage").textContent=
            recording.message||"Готово к началу записи";

        el("v4RecChannel").textContent=
            "Канал: "+
            (S.voice?.current||"Не подключён");

        const canStart=!window.canAct||canAct("record.start");
        const canStop=!window.canAct||canAct("record.stop");

        el("v4RecStart").disabled=
            active||!recording.available||!canStart;

        el("v4RecStop").disabled=
            !["starting","consent","recording"].includes(
                recording.state
            )||!canStop;

        el("v4RecIcon").classList.toggle(
            "active",
            recording.state==="recording"
        );

        el("v4RecTime").textContent=
            recording.started
            ?duration(
                Math.min(
                    recording.duration,
                    Date.now()/1000-recording.started
                )
            )
            :"00:00:00";

        el("v4RecDiagnostic").textContent=
            "Согласие: "+
            recording.approved+" / "+recording.required+
            " · Кадров со звуком: "+recording.frames+
            " · Ошибок: "+recording.errors;

        if(
            recording.last_saved
            && recording.last_saved!==savedAt
            && el("tab-record").classList.contains("active")
        ){
            savedAt=recording.last_saved;
            run(refreshArchive);
        }
    }

    document.querySelector(
        '[data-tab="record"]'
    ).addEventListener("click",()=>{

        run(refreshArchive);

        setTimeout(pollStatus,100);
    });

    el("guildSel").addEventListener("change",()=>{

        archiveVersion++;
        archiveServer=null;

        releasePlayer();

        el("v4RecList").replaceChildren();

        if(el("tab-record").classList.contains("active")){
            setTimeout(()=>run(refreshArchive),0);
        }
    });

    const observer=new MutationObserver(()=>{

        if(el("app").classList.contains("hidden")){

            archiveVersion++;
            releasePlayer();
            el("v4RecList").replaceChildren();

            queueSignature="";
            el("v4Queue").replaceChildren();
        }
    });

    observer.observe(el("app"),{
        attributes:true,
        attributeFilter:["class"]
    });

    setInterval(()=>{

        if(el("app").classList.contains("hidden")){
            return;
        }

        renderQueue();
        renderRecord();

        if(
            el("tab-record").classList.contains("active")
            &&gid
            &&archiveServer!==String(gid)
        ){
            archiveServer=String(gid);
            run(refreshArchive);
        }

    },1000);

    window.addEventListener("beforeunload",()=>{

        if(currentAudioURL){
            URL.revokeObjectURL(currentAudioURL);
        }
    });

})();
