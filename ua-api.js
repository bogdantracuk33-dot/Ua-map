/* Цілі з DIMAP.LIVE через твій окремий воркер (worker.js) */
(function(){
    /* ВСТАВ СЮДИ АДРЕСУ СВОГО ВОРКЕРА, напр. 'https://ua-radar-targets.твійнік.workers.dev' */
    var WORKER_URL = 'https://ua-radar-targets.bogdantracuk33.workers.dev/';
    var url = WORKER_URL || 'https://api.dimap.live/api/polling';
    var lastOk = Date.now(), busy = false, timer;
    var KINDS = [
        [/geran5/, {type:'shahed', subtype:'geran5'}], [/geran4|reactive/, {type:'shahed', icon:'shahed238'}],
        [/shahed|geran/, {type:'shahed', subtype:'shahed136'}], [/gerbera/, {type:'shahed', subtype:'gerbera'}],
        [/scout|zala|recon/, {type:'shahed', icon:'gerbera'}], [/kinzhal/, {type:'rocket', subtype:'kinzhal'}],
        [/kalibr/, {type:'rocket', subtype:'kalibr'}], [/iskander.?k/, {type:'rocket', subtype:'iskander_k'}],
        [/iskander|ballist/, {type:'rocket', subtype:'iskander_m'}], [/kab|bomb/, {type:'rocket', subtype:'kab'}],
        [/rocket|missile|kh|cruise/, {type:'rocket', icon:'kh101'}], [/mig/, {type:'aviation', subtype:'mig31k'}],
        [/tu.?95/, {type:'aviation', subtype:'tu95ms'}], [/tu.?160/, {type:'aviation', subtype:'tu160'}],
        [/tu.?22/, {type:'aviation', subtype:'tu22m3'}], [/aviation|su.?\d/, {type:'aviation', icon:'su35'}]
    ];
    function clean(s){ return String(s || '').replace(/[<>&"'`]/g, '').slice(0, 80); }
    function convert(json){
        var block = json.data ? json.data.targets : json, out = {};
        var now = Date.parse(block.timestamp) || Date.now();
        block.targets.forEach(function(t){
            var lat = Number(t.lat), lng = Number(t.lng), seen = Date.parse(t.lastSeen);
            if (!isFinite(lat) || !isFinite(lng) || t.status === 'lost' || now - seen > 600000) return;
            var found = KINDS.find(function(k){ return k[0].test(String(t.type).toLowerCase()); });
            var item = Object.assign({ type:'unknown', subtype:'unknown' }, found && found[1]);
            if (item.icon) item.subtype = '';
            out['dm_' + String(t.id).replace(/[^\w-]/g, '')] = Object.assign(item, {
                api:true,
                route:(t.history || []).map(function(p){ return [Number(p.lat), Number(p.lng)]; }).filter(function(p){ return isFinite(p[0]) && isFinite(p[1]); }),
                launch:t.launch && isFinite(t.launch.lat) && isFinite(t.launch.lng) ? { name:clean(t.launch.name), lat:Number(t.launch.lat), lng:Number(t.launch.lng) } : null,
                lat:lat, lng:lng, rotation:Number(t.bearing) || 0, label:clean(t.name),
                speedKmh:Number(t.speed) || 0, speedSource:Number(t.speed) > 0 ? 'calculated' : 'default', desc:'',
                time:new Date(seen || now).toLocaleTimeString('uk-UA', {timeZone:'Europe/Kyiv', hour:'2-digit', minute:'2-digit'})
            });
        });
        return out;
    }
    async function poll(){
        clearTimeout(timer);
        if (busy) return;
        if (!document.hidden) {
            busy = true;
            try {
                var r = await fetch(url, { cache:'no-store', signal:AbortSignal.timeout(8000) });
                if (!r.ok) throw new Error(r.status);
                setApiThreats(convert(await r.json()));
                lastOk = Date.now();
            } catch (e) {
                if (Date.now() - lastOk > 120000) setApiThreats({});   // старі цілі не тримаємо
            }
            busy = false;
        }
        timer = setTimeout(poll, 15000);
    }
    document.addEventListener('visibilitychange', function(){ if (!document.hidden) poll(); });
    poll();
})();
