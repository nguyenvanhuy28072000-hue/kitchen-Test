
let latestSnapshot = null; 
// 時間編集中の注文ID
let editingTimeId = null;

let courseData = {};
let courseDuration = {};
let courseIngredients = {};
// 音声通知用

let audioContext = null;

let soundInterval = null;

// 通知済みの記録

let notifiedAlerts = {};

// 現在表示中の通知

let activeNotifications = {};

// 音を止めた状態かどうか

let alarmSoundStopped = true;

function loadCourses(){

    return window.db.collection("courses")
    .get()
    .then(snapshot=>{

        courseData = {};
        courseDuration = {};
        courseIngredients = {};
        const select =
        document.getElementById("courseSelect");

        select.innerHTML =
        '<option value="">コース選択</option>';

        snapshot.forEach(doc=>{

            const data = doc.data();

            courseData[doc.id] = data.dishes;
            courseDuration[doc.id] = data.duration;
            courseIngredients[doc.id] =
    data.ingredients || {};
    
            select.innerHTML += `
                <option value="${doc.id}">
                    ${doc.id}
                </option>
            `;

        });

    });

}


// 画面操作で音を有効にする（確認音は鳴らさない）
let alarmFollowup = null;

function updateSoundStatus(){
    const status = document.getElementById("soundStatus");
    if(!status) return;
    const supported = window.AudioContext || window.webkitAudioContext;
    const ready = audioContext && audioContext.state === "running";
    status.className = ready ? "soundStatus soundReady" : "soundStatus";
    status.textContent = !supported ? "音声非対応" :
        ready ? "🔊 音声有効" : "🔇 画面をタップして音声を有効にする";
}

function enableSound(){
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if(!AudioCtx) return;
    try {
        if(!audioContext || audioContext.state === "closed"){
            audioContext = new AudioCtx();
            audioContext.onstatechange = function(){
                updateSoundStatus();
                if(audioContext.state === "running") startAlarmSound();
                else clearAlarmTimers();
            };
        }
        if(audioContext.state === "running"){
            updateSoundStatus();
            startAlarmSound();
            return;
        }
        // iOS Safari: 操作イベント内で再開し、無音の短い音を開始
        const resume = audioContext.resume();
        const silent = audioContext.createBufferSource();
        silent.buffer = audioContext.createBuffer(1, 1, audioContext.sampleRate);
        silent.connect(audioContext.destination);
        silent.start(0);
        Promise.resolve(resume).then(function(){
            updateSoundStatus();
            startAlarmSound();
        }).catch(function(error){
            updateSoundStatus();
            console.warn("音声を再開できませんでした", error);
        });
    } catch(error){
        updateSoundStatus();
        console.warn("音声の初期化に失敗しました", error);
    }
}

document.addEventListener("touchend", enableSound, true);
document.addEventListener("click", enableSound, true);
document.addEventListener("keydown", enableSound, true);
updateSoundStatus();

// 音を鳴らす
function playAlarm(frequency){
    if(!audioContext || audioContext.state !== "running") return;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    gain.gain.value = 0.25;
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.3);
}

function clearAlarmTimers(){
    if(soundInterval !== null) clearInterval(soundInterval);
    if(alarmFollowup !== null) clearTimeout(alarmFollowup);
    soundInterval = null;
    alarmFollowup = null;
}

function hasPassedLO(){
    return Object.keys(activeNotifications).some(function(key){
        return activeNotifications[key].stage === "passed";
    });
}

function startAlarmSound(){
    if(!audioContext || audioContext.state !== "running" ||
       alarmSoundStopped || !Object.keys(activeNotifications).length ||
       soundInterval !== null) return;

    function ring(){
        if(alarmSoundStopped || !Object.keys(activeNotifications).length) return;
        if(hasPassedLO()){
            playAlarm(1200);
            alarmFollowup = setTimeout(function(){
                alarmFollowup = null;
                if(!alarmSoundStopped && hasPassedLO()) playAlarm(800);
            }, 350);
        }else{
            playAlarm(700);
        }
    }

    ring();
    soundInterval = setInterval(ring, 800);
}

// 音と通知を止める（表示中の注文・段階だけ確認済みにする）
function stopLOAlarm(){
    Object.keys(activeNotifications).forEach(function(key){
        activeNotifications[key].orderKeys.forEach(function(orderKey){
            notifiedAlerts[orderKey] = true;
        });
    });
    clearAlarmTimers();
    activeNotifications = {};
    alarmSoundStopped = true;
    renderLONotifications();
}

// 通知画面を表示する（コース一覧と同じ配色・料理順、閲覧専用）
function renderLONotifications(){
    const area = document.getElementById("loNotificationArea");
    if(!area) return;
    const keys = Object.keys(activeNotifications).sort(function(a,b){
        return activeNotifications[a].loTime - activeNotifications[b].loTime;
    });
    const row = document.getElementById("loNotificationRow");
    if(row) row.hidden = keys.length === 0;
    if(!keys.length){
        area.innerHTML = "";
        area.loHtml = "";
        return;
    }

    let html = '<div class="loNoticeBox"><h3>🔔 L.O.通知</h3>';
    keys.forEach(function(key){
        const notice = activeNotifications[key];
        const lo = new Date(notice.loTime);
        const loText = String(lo.getHours()).padStart(2,"0") + ":" +
            String(lo.getMinutes()).padStart(2,"0");
        const passed = notice.stage === "passed";
        const label = passed ? "L.O.過ぎ" : "L.O.10分前";
        const dishCount = notice.orders.reduce(function(max, order){
            return Math.max(max, (order.dishes || []).length);
        }, 9);

        html += '<div class="loNoticeGroup ' + (passed ? 'loNoticePassed' : '') +
            '"><h3>' + loText + '　' + label + '</h3>' +
            '<div class="loNoticeScroll"><table class="loNoticeTable">' +
            '<thead><tr><th>時間</th><th>コース</th><th>人数</th><th>卓番</th><th>L.O.</th>';
        for(let i = 0; i < dishCount; i++){
            html += '<th>料理' + (i + 1) + '</th>';
        }
        html += '<th>追加料理</th></tr></thead><tbody>';

        notice.orders.forEach(function(order){
            html += '<tr><td class="loNoticeTime">' + escapeLOText(order.time) +
                '</td><td class="loNoticeCourse">' + escapeLOText(order.course) +
                '</td><td class="peopleCell">' + escapeLOText(order.people) +
                '名</td><td class="tableCell">' + escapeLOText(order.table) +
                '</td><td class="loNoticeDeadline">' + loText + '</td>';
            const dishes = order.dishes || [];
            for(let i = 0; i < dishCount; i++){
                const dish = dishes[i];
                html += dish ? '<td class="dish dish' + i + (dish.done ? ' done' : '') +
                    '">' + escapeLOText(dish.name) + '</td>' :
                    '<td class="loNoticeEmpty">—</td>';
            }
            html += '<td>';
            (order.extraDishes || []).forEach(function(dish){
                html += '<span class="loNoticeExtra extraDish' + (dish.done ? ' done' : '') +
                    '">★' + escapeLOText(dish.name) + '</span>';
            });
            html += '</td></tr>';
        });
        html += '</tbody></table></div></div>';
    });
    html += '<button onclick="stopLOAlarm()">🔕 音を止める</button></div>';
    // 同じ内容ならDOMを壊さない（ボタン操作・横スクロールを維持）
    if(area.loHtml !== html){
        area.innerHTML = html;
        area.loHtml = html;
    }
}

// 表示用の文字を安全に処理する
function escapeLOText(value){

    return String(value == null ? "" : value)
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/'/g,"&#39;");
}


// L.O.通知をチェックする（同時刻の対象コースをまとめる）
function checkLOAlarms(docs){
    const now = Date.now();
    const groups = {};
    docs.forEach(function(doc){
        const order = doc.data();
        if(!order.time) return;
        const parts = order.time.split(":");
        const duration = Number(courseDuration[order.course]);
        if(!isFinite(duration) || duration <= 0) return;
        const start = new Date();
        start.setHours(Number(parts[0]), Number(parts[1]), 0, 0);
        const loTime = start.getTime() + duration * 60000;
        if(!isFinite(loTime)) return;

        const stage = now >= loTime ? "passed" :
            now >= loTime - 10 * 60000 ? "before" : "";
        if(!stage) return;
        const key = loTime + "_" + stage;
        if(!groups[key]){
            groups[key] = {loTime: loTime, stage: stage, orders: [], orderKeys: []};
        }
        const group = groups[key];
        group.orders.push(order);
        group.orderKeys.push(JSON.stringify([doc.id, loTime, stage]));
    });

    const next = {};
    Object.keys(groups).forEach(function(key){
        const group = groups[key];
        if(group.orderKeys.some(function(orderKey){return !notifiedAlerts[orderKey];})){
            next[key] = group;
        }
    });
    const wasPassed = hasPassedLO();
    activeNotifications = next;
    alarmSoundStopped = Object.keys(next).length === 0;
    if(alarmSoundStopped || wasPassed !== hasPassedLO()) clearAlarmTimers();
    renderLONotifications();
    startAlarmSound();
}

//③ コース追加
//「追加」ボタンを押した時の処理。
function addCourse() {
  //開始時間取得。
  const time = document.getElementById("courseTime").value;
  //コース取得。
  const course = document.getElementById("courseSelect").value;
  //人数取得。
  const people = document.getElementById("people").value;
  //卓番号取得。
  const table = document.getElementById("tableNo").value;

  //未入力チェック
  if (!time || !course || !people || !table) {
    alert("未入力があります");  //どれか空なら表示
    return;
  }

//注文データ作成。
    const user = firebase.auth().currentUser;
    window.db.collection("orders").add({
    //基本情報
    userId: user.uid,
    time,
    course,
    people: Number(people),
    table,
  
  //料理一覧生成。
    dishes: (courseData[course] || []).map(d => ({
      name: d,
      done: false, //未提供状態。
    })),
  
    extraDishes: [],  //追加料理用。
  
    createdAt: Date.now() //登録時刻保存。
    });

    document.getElementById("people").value = "";
    document.getElementById("tableNo").value = "";
}

// 主要食材の合計を計算
function renderIngredientSummary(snapshot){

    const totals = Object.create(null);

    snapshot.forEach(function(doc){

        const order = doc.data();

        const people = Number(order.people) || 0;

        const course = order.course;

        const dishes = order.dishes || [];

        const originalDishes =
            courseData[course] || [];

        const ingredients =
            courseIngredients[course] || {};

        dishes.forEach(function(dish){

            // 料理名から食材設定を探す
            const index =
                originalDishes.indexOf(dish.name);

            if(index === -1) return;

            const items =
                ingredients[String(index)] || [];

            items.forEach(function(item, ingredientIndex){

                const name =
                    String(item.name || "").trim();

                const unit =
                    String(item.unit || "").trim();

                const quantity =
                    Number(item.quantity);

                if(!name || !unit ||
                   !isFinite(quantity) ||
                   quantity <= 0) return;

                // 同じ食材・同じ単位を合算
                const key =
                    JSON.stringify([name,unit]);

                if(!totals[key]){

                    totals[key] = {

                        name: name,
                        unit: unit,
                        quantity: 0,
                        dishPosition: index,
                        ingredientPosition: ingredientIndex

                    };

                }

                // 複数の料理に使う食材は、最も早い料理の位置に表示
                if(index < totals[key].dishPosition ||
                   (index === totals[key].dishPosition &&
                    ingredientIndex < totals[key].ingredientPosition)){
                    totals[key].dishPosition = index;
                    totals[key].ingredientPosition = ingredientIndex;
                }

                totals[key].quantity +=
                    quantity * people;

            });

        });

    });

    const head =
        document.getElementById(
            "ingredientSummaryHead"
        );

    const body =
        document.getElementById(
            "ingredientSummaryBody"
        );

    if(!head || !body) return;

    // 料理①から順番に、同じ料理内は食材の登録順に表示
    const keys = Object.keys(totals).sort(function(a,b){
        const first = totals[a];
        const second = totals[b];
        return first.dishPosition - second.dishPosition ||
            first.ingredientPosition - second.ingredientPosition ||
            first.name.localeCompare(second.name, "ja") ||
            first.unit.localeCompare(second.unit, "ja");
    });

    if(keys.length === 0){

        head.innerHTML = "";

        body.innerHTML =
            "<tr><td>集計対象の食材がありません</td></tr>";

        return;

    }

    let headHtml = "<tr><th>食材</th>";

    let bodyHtml = "<tr><td>合計</td>";

    keys.forEach(function(key){

        const item = totals[key];

        const quantity =
            Math.round(item.quantity * 1000) / 1000;

        headHtml +=
            "<th>" +
            escapeLOText(item.name) +
            "</th>";

        bodyHtml +=
            "<td>" +
            quantity +
            escapeLOText(item.unit) +
            "</td>";

    });

    head.innerHTML = headHtml + "</tr>";

    body.innerHTML = bodyHtml + "</tr>";

}
//⑤ 注文表示
//画面表示担当。
function renderOrders(snapshot) {

  // 時間編集中は画面を再描画しない
  if(editingTimeId !== null) return;

  const body = document.getElementById("courseBody");
  body.innerHTML =　"";

let startedHtml = "";
let waitingHtml = "";
  
  snapshot.docs
  
  //並び替え
  .sort((a,b)=>{
  const timeCompare =
    a.data().time.localeCompare(b.data().time);  //時間順

  if(timeCompare !== 0) return timeCompare;

  //同じ時間なら
  return (a.data().createdAt || 0) -
         (b.data().createdAt || 0);
})

//⑥ラストオーダー計算
.forEach(doc=>{
    const order = doc.data();
    const id = doc.id;
let courseOptions = "";

Object.keys(courseData).forEach(course=>{

    courseOptions += `
    <option value="${course}"
    ${order.course===course?"selected":""}>
        ${course}
    </option>
    `;

});
    const [h, m] = order.time.split(":");  //開始時刻分解。h=hour,m=minues

    const lo = new Date(); //日時作成。
    lo.setHours(Number(h), Number(m) + Number(courseDuration[order.course]), 0, 0); //コース時間加算。

    let loText =
      lo.getHours().toString().padStart(2,"0") +
      ":" +
      lo.getMinutes().toString().padStart(2,"0");

const now = new Date();

//⑦ 残り時間計算
// 残り時間計算(L.Oまで何分か。)
const remainMinutes =
  Math.ceil((lo.getTime() - now.getTime()) / 60000);

//⑧進捗バー計算
//開始時刻。
const startMinutes =
  Number(h) * 60 + Number(m);

//現在時刻。
const nowMinutes =
  now.getHours() * 60 +
  now.getMinutes();

//コース時間。
const duration =
  courseDuration[order.course];
const totalCols =
  order.dishes.length +
  ((order.extraDishes && order.extraDishes.length) || 0);

//進捗率。
let progress =
  ((nowMinutes - startMinutes) / duration) * 100;

if(progress < 0) progress = 0;
if(progress > 100) progress = 100;

const colors = [
    "#eeeeee",
    "#d6ecff",
    "#dff7df",
    "#fff7c7",
    "#ffe4c4",
    "#ffd6d6",
    "#e8d6ff",
    "#d6fff7",
    "#ffe8b3",
    "#d9f0ff"
];

const courseNames = Object.keys(courseData);

const colorIndex =
courseNames.indexOf(order.course) % colors.length;

const rowColor = colors[colorIndex];

let loClass = "";
let progressClass = "";

//⑩ 色変更
//L.O超過。
if(now.getTime() >= lo.getTime()){

  loClass = "loRed";
  loText += "<br>L.O.過ぎ";

  progressClass = "progressRed";

}
else if(remainMinutes <= 10){

  loClass = "loRed"; 
  progressClass = "progressRed";  //バー赤。

}
else if(remainMinutes <= 30){

  loClass = "loYellow";
  progressClass = "progressYellow"; //黄色。

}

    let html = `
      <tr style="background:${rowColor}">

        <td>
          <button onclick="addExtraDish('${id}')">
            ＋料理
          </button>
        </td>
        
        <td>
          <button onclick="deleteOrder('${id}')">
            削除
          </button>
        </td>

        <td>
  <input type="time"
    id="time-${id}"
    value="${order.time}"
    onfocus="startTimeEdit('${id}')">

  <button
    id="saveTime-${id}"
    class="timeSaveButton"
    style="display:none;"
    onclick="saveTimeEdit('${id}')">
    確定
  </button>

  <button
    id="cancelTime-${id}"
    style="display:none;"
    onclick="cancelTimeEdit()">
    取消
  </button>
</td>

        <td>
          <select onchange="updateCourse('${id}',this.value)">
            ${courseOptions}
            </select>
        </td>

                <td class="peopleCell">
          <input type="number"
            value="${order.people}"
            onchange="updateField('${id}','people',this.value)">名
        </td>

        <td class="tableCell">
          <input type="text"
            value="${escapeLOText(order.table)}"
            onchange="updateField('${id}','table',this.value)">
        </td>

        <td
  id="lo-${id}"
  class="${loClass}">
  ${loText}
</td>
    `;

//⑪ 料理表示
    //料理を1セルずつ作成
    order.dishes.forEach((dish, i) => {
      html += `
      
        <td
            class="dish dish${i} ${dish.done ? "done" : ""}"
            draggable="true"
            ondragstart="dragDish('${id}',${i})"
            ondragover="event.preventDefault()"
            ondrop="dropDish('${id}',${i})"
            onclick="toggleDish('${id}',${i})"
          >
            ${dish.name}
        </td>
      `;
    });
    
//⑫ 追加料理表示
if(order.extraDishes){

  order.extraDishes.forEach((dish,i)=>{

    html += `
      <td
        class="dish extraDish ${dish.done ? 'done' : ''}"
      
        draggable="true"
      
        ondragstart="dragExtraDish('${id}',${i})"
      
        ondragover="event.preventDefault()"
      
        ondrop="dropExtraDish('${id}',${i})"
      
        onclick="toggleExtraDish('${id}',${i})"
      >
        ★${dish.name}
      </td>
    `;

  });

}

    html += `
</tr>

<tr style="background:${rowColor}">
  <td colspan="7"></td>

  <td colspan="${totalCols}">
    <div class="progressWrap">
      <div
        id="progress-${id}"
        class="progressBar ${progressClass}"
        style="width:${progress}%">
      </div>
    </div>
  </td>

</tr>
`;

    const started =
  nowMinutes >= startMinutes;

  if(started){
    startedHtml += html;
  }else{
    waitingHtml += html;
  }
  });
  body.innerHTML =

    `

    <tr>

        <td colspan="20" class="sectionTitle">

            進行中コース

        </td>

    </tr>

    <!-- L.O.通知エリア -->

    <tr id="loNotificationRow" hidden>

        <td colspan="20" style="padding:10px;">

            <div id="loNotificationArea"></div>

        </td>

    </tr>

    `

    +

    startedHtml

    +

    `

    <tr>

        <td colspan="20" class="sectionTitle">

            開始前コース

        </td>

    </tr>

    `

    +

    waitingHtml;
    renderLONotifications();
}

//⑭ 更新処理
// 時間編集開始
function startTimeEdit(id){

    if(editingTimeId !== null &&
       editingTimeId !== id){

        document.getElementById(
            "time-" + id
        ).blur();

        alert("先に編集中の時間を確定してください");
        return;
    }

    editingTimeId = id;

    document.getElementById(
        "saveTime-" + id
    ).style.display = "inline-block";

    document.getElementById(
        "cancelTime-" + id
    ).style.display = "inline-block";
}


// 時間変更を確定
// 時間変更を確定
function saveTimeEdit(id){

    if(editingTimeId !== id) return;

    const input = document.getElementById(
        "time-" + id
    );

    const button = document.getElementById(
        "saveTime-" + id
    );

    const cancelButton = document.getElementById(
        "cancelTime-" + id
    );

    const time = input.value;

    if(!time){
        alert("時間を入力してください");
        return;
    }

    // 保存中は操作できないようにする
    button.disabled = true;
    cancelButton.disabled = true;
    input.disabled = true;

    button.textContent = "保存中";

    window.db.collection("orders")
    .doc(id)
    .update({
        time: time
    })
    .then(function(){

        editingTimeId = null;

        if(latestSnapshot){
            renderOrders(latestSnapshot);
        }

    })
    .catch(function(error){

        button.disabled = false;
        cancelButton.disabled = false;
        input.disabled = false;

        button.textContent = "確定";

        console.error(error);
        alert("時間の変更に失敗しました");

    }); 
}

 
// 時間編集を取り消す
function cancelTimeEdit(){

    editingTimeId = null;

    if(latestSnapshot){
        renderOrders(latestSnapshot);
    }
}

window.startTimeEdit = startTimeEdit;
window.saveTimeEdit = saveTimeEdit;
window.cancelTimeEdit = cancelTimeEdit;
   function updateField(orderId, field, value) {
  const ref = window.db.collection("orders").doc(orderId);

  ref.update({
    [field]: field === "people" ? Number(value) : value
  });
}

//⑮ 完了済み表示
function renderCompleted(snapshot) {
  const body = document.getElementById("completedBody");
  body.innerHTML = "";

  snapshot.docs
.sort((a,b)=>
 (a.data().sortOrder || 0) -
 (b.data().sortOrder || 0)
)
.forEach(doc=>{
    const d = doc.data();

if(
  d.completedAt &&
  Date.now() - d.completedAt >
  60 * 60 * 1000
){
  window.db
    .collection("completedOrders")
    .doc(doc.id)
    .delete();

  return;
}

    body.innerHTML += `
      <tr>
        <td>${d.time}</td>
        <td>${d.course}</td>
        <td>${d.people}</td>
        <td>${d.table}</td>
        <td>${d.completedTime || ""}</td>
        <td>
          <button onclick="restoreOrder('${doc.id}')">戻す</button>
        </td>
      </tr>
    `;
  });
}

//⑰ 提供済み切替
//料理タップ時。
function toggleDish(orderId, index) {
  const ref = window.db.collection("orders").doc(orderId);

  ref.get().then(doc => {
    const data = doc.data();

    const extra = data.extraDishes || [];
    
    data.dishes[index].done = !data.dishes[index].done;

    const allDone =

    data.dishes.every(function(d){

        return d.done;

    }) &&

    (

        extra.length === 0 ||

        extra.every(function(d){

            return d.done;

        })

    );

//全部完了したら「conpleteOrder」に移動
    if (allDone) {
      window.db.collection("completedOrders").add({
        ...data,
        completedTime: new Date().toLocaleTimeString("ja-JP"),
        completedAt: Date.now()
      });

      ref.delete();
    } else {
      ref.update({ dishes: data.dishes });
    }
  });
}

function toggleExtraDish(orderId,index){

    const ref =
    window.db.collection("orders").doc(orderId);

    ref.get().then(function(doc){

        const data = doc.data();

        const extra = data.extraDishes || [];

        // 提供状態切替
        extra[index].done =
        !extra[index].done;

        // 全部提供済み？
        const allDone =
        data.dishes.every(function(d){
            return d.done;
        }) &&
        extra.every(function(d){
            return d.done;
        });

        if(allDone){

            window.db.collection("completedOrders").add({
                userId:data.userId,
                time:data.time,
                course:data.course,
                people:data.people,
                table:data.table,
                dishes:data.dishes,
                extraDishes:extra,
                createdAt:data.createdAt,

                completedTime:
                new Date().toLocaleTimeString("ja-JP"),

                completedAt:
                Date.now()

            });

            ref.delete();

        }else{

            ref.update({

                extraDishes:extra

            });

        }

    });

}

//⑱ 削除
function deleteOrder(id) {
  if (confirm("削除しますか？")) {
    window.db.collection("orders").doc(id).delete();
  }
}

//⑲ 戻す
function restoreOrder(id) {
  window.db.collection("completedOrders").doc(id).get()
    .then(doc => {
      const data = doc.data();

      delete data.completedTime;
      delete data.completedAt;
      
      window.db.collection("orders").add(data);

      window.db.collection("completedOrders").doc(id).delete();
    });
}

//⑳ 追加料理
function addExtraDish(orderId){

  const choice = prompt(
`追加料理を選択(番号を入力してください)

0: 追加料理を削除
1: 焼き鳥
2: 宮炭`
  );

  const ref =
    window.db.collection("orders").doc(orderId);

  ref.get().then(doc=>{

    const data = doc.data();

    let extra =
      data.extraDishes || [];

    // 0なら最後の追加料理を削除
    if(choice === "0"){

      if(extra.length === 0){
        alert("追加料理がありません");
        return;
      }

      extra.pop();

      ref.update({
        extraDishes: extra
      });

      return;
    }

    let name = "";

    if(choice === "1") name = "焼き鳥";
    if(choice === "2") name = "宮炭";

    if(!name) return;

    extra.push({
      name:name,
      done:false
    });

    ref.update({
      extraDishes: extra
    });

  });

}

//㉑ コース変更
function updateCourse(orderId, newCourse) {

  window.db.collection("orders")
.doc(orderId)
.update({

    course:newCourse,

    dishes: (courseData[newCourse] || []).map(d => ({
        name:d,
        done:false
    })),

    extraDishes:[]

});

}

function logout() {
  firebase.auth().signOut().then(() => {
    window.location.href = "login.html";
  });
}
let dragOrderId = null;
let dragIndex = null;

function dragDish(orderId, index) {
    dragOrderId = orderId;
    dragIndex = index;
}

function dropDish(orderId, dropIndex) {

    if (dragOrderId !== orderId) return;
    if (dragIndex === null) return;

    const ref = window.db.collection("orders").doc(orderId);

    ref.get().then(doc => {

        const data = doc.data();

        const dishes = data.dishes;

        const item = dishes.splice(dragIndex,1)[0];

        dishes.splice(dropIndex,0,item);

        ref.update({
            dishes:dishes
        });

        dragIndex = null;
        dragOrderId = null;

    });

}

let dragExtraIndex = null;
let dragExtraOrderId = null;

function dragExtraDish(orderId,index){

    dragExtraOrderId = orderId;
    dragExtraIndex = index;

}

function dropExtraDish(orderId,dropIndex){

    if(dragExtraOrderId !== orderId) return;

    const ref = window.db.collection("orders").doc(orderId);

    ref.get().then(doc=>{

        const data = doc.data();

        const extra = data.extraDishes || [];

        const item = extra.splice(dragExtraIndex,1)[0];

        extra.splice(dropIndex,0,item);

        ref.update({
            extraDishes:extra
        });

        dragExtraIndex = null;
        dragExtraOrderId = null;

    });

}

window.logout = logout;
window.enableSound = enableSound;
window.stopLOAlarm = stopLOAlarm;
window.addCourse = addCourse;
window.deleteOrder = deleteOrder;
window.updateField = updateField;
window.updateCourse = updateCourse;
window.toggleDish = toggleDish;
window.restoreOrder = restoreOrder;
window.toggleExtraDish = toggleExtraDish;
window.dragDish = dragDish;
window.dropDish = dropDish;
window.dragExtraDish = dragExtraDish;
window.dropExtraDish = dropExtraDish;

firebase.auth().onAuthStateChanged(user => {
    if (!user){
        window.location.href = "login.html";
        return;
    }
    loadCourses().then(()=>{
        const user = firebase.auth().currentUser;
        window.db.collection("orders")
        .where("userId","==",user.uid)
        .onSnapshot(snapshot=>{

    latestSnapshot = snapshot;

    renderOrders(snapshot);
    checkLOAlarms(snapshot.docs);

    // 主要食材合計
    renderIngredientSummary(snapshot);

});
        window.db.collection("completedOrders")
        .where("userId","==",user.uid)
        .onSnapshot(snapshot=>{
           
             renderCompleted(snapshot);
        });
    });
});
//㉒ 1秒ごと更新
setInterval(() => {

    if(!firebase.auth().currentUser || !latestSnapshot) return;
    const snapshot = latestSnapshot;

        // L.O.通知を確認
        checkLOAlarms(snapshot.docs);

        // 進捗バーを更新
        snapshot.forEach(doc => {

            const order = doc.data();
            const id = doc.id;

            const [h,m] = order.time.split(":");

            const now = new Date();

            const startMinutes =
                Number(h) * 60 + Number(m);

            const nowMinutes =
                now.getHours() * 60 +
                now.getMinutes();

            const duration =
                courseDuration[order.course];

            if(!duration) return;

            let progress =
                ((nowMinutes - startMinutes)
                / duration) * 100;

            if(progress < 0) progress = 0;
            if(progress > 100) progress = 100;

            const bar =
                document.getElementById(
                    `progress-${id}`
                );

            if(bar){
                bar.style.width =
                    progress + "%";
            }

        });

},1000);

setInterval(() => {
    
  if(latestSnapshot){
    renderOrders(latestSnapshot);
  }

}, 30000); // 30sごと
