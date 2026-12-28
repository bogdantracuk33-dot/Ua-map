/* Маршрут, місце запуску, орієнтовна зона попереду та плавний рух цілей з API */
(function(){
    var css = document.createElement('style');
    css.textContent = '.ur-tip{background:rgba(10,18,13,.94);color:#f1f5f2;border:1px solid rgba(255,255,255,.14);border-radius:10px;font:600 11px system-ui;box-shadow:none}.ur-tip:before{display:none}'
        + '.ur-flow{animation:urFlow 1.1s linear infinite}@keyframes urFlow{to{stroke-dashoffset:-24}}';
    document.head.appendChild(css);

    map.createPane('urRoute').style.zIndex = 450;          // під значками й назвами міст
    var renderer = L.svg({ pane:'urRoute' }), layer = L.layerGroup().addTo(map), selected = null;

    /* точка на відстані km за курсом deg */
    function ahead(lat, lng, deg, km){
        var r = deg * Math.PI / 180;
        return [lat + km * Math.cos(r) / 111.32, lng + km * Math.sin(r) / (111.32 * Math.cos(lat * Math.PI / 180))];
    }
    function add(shape){ return shape.addTo(layer); }
    function line(points, opts){ return add(L.polyline(points, Object.assign({ renderer:renderer, interactive:false, lineCap:'round' }, opts))); }
    function dot(p, color, text, fill){
        var m = add(L.circleMarker(p, { renderer:renderer, radius:5, color:color, weight:2, fillColor:fill || '#0b120e', fillOpacity:1 }));
        if (text) m.bindTooltip(text, { permanent:true, direction:'top', className:'ur-tip', offset:[0,-4] });
    }
    function draw(){
        layer.clearLayers();
        var t = selected && currentThreats[selected];
        if (!t || !t.api) return;
        var color = UA_TARGET_COLOR[uaTarget(t.type, t.icon || t.subtype).type], here = [t.lat, t.lng];
        if (t.speedKmh > 0) {                               // зона: куди може долетіти за 10 хв, ±20°
            var km = Math.min(t.speedKmh / 6, 120), zone = [here];
            for (var a = -20; a <= 20; a += 5) zone.push(ahead(t.lat, t.lng, t.rotation + a, km));
            add(L.polygon(zone, { renderer:renderer, interactive:false, color:color, weight:1, opacity:.6, dashArray:'4 6', fillColor:color, fillOpacity:.13 }))
                .bindTooltip('≈10 хв · орієнтовно', { permanent:true, direction:'center', className:'ur-tip' }).openTooltip();
        }
        var route = (t.route || []).concat([here]);
        if (route.length > 1) {
            line(route, { color:color, weight:9, opacity:.18 });
            line(route, { color:color, weight:3, opacity:.95 });
            line(route, { color:'#fff', weight:2, opacity:.75, dashArray:'2 22', className:'ur-flow' });
            dot(route[0], color, '', color);
        }
        if (t.launch) {
            var from = [t.launch.lat, t.launch.lng];
            line([from, route[0]], { color:color, weight:1.5, opacity:.6, dashArray:'6 8' });
            dot(from, color, 'Запуск ≈ ' + t.launch.name);
        }
    }
    function details(t){
        var rows = [];
        if (t.launch) rows.push('Запуск (орієнтовно): ' + t.launch.name);
        var r = (t.route || []).concat([[t.lat, t.lng]]), km = 0;
        for (var i = 1; i < r.length; i++) km += map.distance(r[i-1], r[i]) / 1000;
        if (r.length > 1) rows.push('Пройдено за маршрутом: ' + Math.round(km) + ' км');
        if (t.speedKmh > 0) rows.push('Зона попереду орієнтовна: ціль може змінити курс. Орієнтуйтесь на тривогу.');
        return rows.join('\n');
    }

    /* показати весь маршрут так, щоб картка його не закривала */
    function fit(t){
        var points = (t.route || []).concat([[t.lat, t.lng]]);
        if (t.launch) points.push([t.launch.lat, t.launch.lng]);
        if (points.length < 2) return;
        var card = document.getElementById('threat-info');
        setTimeout(function(){
            var box = card.getBoundingClientRect(), size = map.getSize(), tl = [40, 100], br = [60, 110];
            if (size.x > 700) br[0] = box.width + 50;
            else if (box.top + box.height / 2 > size.y / 2) br[1] = Math.min(card.offsetHeight + 100, size.y - 260);   // картка знизу
            else tl[1] = Math.min(box.bottom + 20, size.y - 270);
            map.fitBounds(L.latLngBounds(points), { paddingTopLeft:tl, paddingBottomRight:br, maxZoom:9 });
        }, 450);
    }
    var show = window.showThreatInfo;
    window.showThreatInfo = function(id, t){
        var result = show.apply(this, arguments);
        selected = id; draw();
        if (t && t.api) {
            fit(t);
            var d = document.getElementById('ti-desc'), more = details(t);
            if (more) d.innerText = more + '\n\n' + d.innerText;
        }
        return result;
    };
    ['hideThreatInfo','showRaionInfo','showLaunchInfo'].forEach(function(name){
        var original = window[name];
        if (!original) return;
        window[name] = function(){
            // showRaionInfo викликається і при кожному оновленні даних: тоді вибір не змінюється
            if (name !== 'showRaionInfo' || !selectedRaionName || arguments[0] !== selectedRaionName) { selected = null; layer.clearLayers(); }
            return original.apply(this, arguments);
        };
    });

    /* "БпЛА невстановленого типу" — це дрон, а не зовсім невідома ціль */
    var setList = window.setApiThreats;
    window.setApiThreats = function(list){
        Object.keys(list).forEach(function(id){
            var t = list[id];
            if (t.type === 'unknown' && /бпла|дрон|шахед/i.test(t.label)) { t.type = 'shahed'; t.subtype = 'unknown_shahed'; }
        });
        setList(list);
    };

    var apply = window.applyThreats;
    window.applyThreats = function(){ apply(); draw(); };

    /* плавний рух уперед: не далі ніж на 45 с від останньої отриманої точки */
    var base = {};
    setInterval(function(){
        if (document.hidden) return;
        Object.keys(base).forEach(function(id){ if (!currentThreats[id]) delete base[id]; });
        Object.keys(currentThreats).forEach(function(id){
            var t = currentThreats[id], marker = threatMarkers[id];
            if (!t.api || !marker || !(t.speedKmh > 0)) return;
            var key = t.lat + ',' + t.lng + ',' + t.rotation;
            if (!base[id] || base[id].key !== key) base[id] = { key:key, at:Date.now() };
            var sec = Math.min((Date.now() - base[id].at) / 1000, 45);
            marker.setLatLng(ahead(t.lat, t.lng, t.rotation, t.speedKmh * sec / 3600));
        });
    }, 1000);
})();
