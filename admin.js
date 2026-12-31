let currentDishes = [];
let currentIngredients = [];
let currentDishes = [];
firebase.auth().onAuthStateChanged(user => {

    if (!user) {
        alert("ログインしてください");
        location.href = "login.html";
        return;
    }

    loadCourses();

});

//-----------------------
// コース一覧取得
//-----------------------

function loadCourses(){

    window.db.collection("courses")
    .get()
    .then(snapshot=>{
        const select =
        document.getElementById("courseSelect");
        select.innerHTML="";
        snapshot.forEach(doc=>{
            select.innerHTML += `
            <option value="${doc.id}">
                ${doc.id}
            </option>
            `;
        });
        if(snapshot.size>0){
            loadCourse();
        }

    })
    .catch(error=>{
        alert(error.message);
    });
}

document
.getElementById("courseSelect")
.addEventListener("change",loadCourse);

//-----------------------
// コース読込
//-----------------------

function loadCourse(){

    const id =
    document.getElementById("courseSelect").value;

    if(id=="") return;

    window.db.collection("courses")
    .doc(id)
    .get()
    .then(doc=>{

        const data = doc.data();

        document.getElementById("duration").value =
        data.duration;

        // Firestoreの料理を配列へコピー
        currentDishes = [...(data.dishes || [])];
        currentIngredients = currentDishes.map(function(dish,index){

    const saved = data.ingredients || {};

    return saved[String(index)] || [];

});
        // 一覧表示
        renderDishList();

    });

}

//-----------------------
// 保存
//-----------------------

function saveCourse(){

    const id =
        document.getElementById("courseSelect").value;

    const duration =
        Number(document.getElementById("duration").value);

    if(!id || duration <= 0){
        alert("コースと時間を確認してください");
        return;
    }

    const ingredients = {};

    for(let i = 0; i < currentDishes.length; i++){

        const items = currentIngredients[i] || [];

        for(let j = 0; j < items.length; j++){

            const item = items[j];

            if(
                !item.name.trim() ||
                !item.unit.trim() ||
                !isFinite(Number(item.quantity)) ||
                Number(item.quantity) <= 0
            ){
                alert(
                    currentDishes[i] +
                    "の食材設定を確認してください"
                );
                return;
            }

        }

        ingredients[String(i)] = items;

    }

    window.db.collection("courses")
    .doc(id)
    .update({

        duration: duration,

        dishes: currentDishes,

        ingredients: ingredients

    })
    .then(function(){

        alert("保存しました");

    })
    .catch(function(error){

        alert("保存失敗：" + error.message);

    });

}

//-----------------------
// コース追加
//-----------------------

function addCourse(){

    const name=
    prompt("新しいコース名");

    if(!name) return;

    window.db.collection("courses")
    .doc(name)
    .set({
        duration:90,
        dishes:[],
        order:Date.now()
    })
    .then(()=>{

        alert("追加しました");

        loadCourses();

    });

}

//-----------------------
// コース削除
//-----------------------

function deleteCourse(){

    const id=
    document.getElementById("courseSelect").value;

    if(!confirm(id+"を削除しますか？")) return;

    window.db.collection("courses")
    .doc(id)
    .delete()
    .then(()=>{

        alert("削除しました");

        loadCourses();

    });

}

//-----------------------
// コース名変更
//-----------------------

function renameCourse(){

    const oldName=
    document.getElementById("courseSelect").value;

    const newName=
    prompt("新しいコース名");

    if(!newName) return;

    window.db.collection("courses")
    .doc(oldName)
    .get()
    .then(doc=>{

        return window.db
        .collection("courses")
        .doc(newName)
        .set(doc.data());

    })
    .then(()=>{

        return window.db
        .collection("courses")
        .doc(oldName)
        .delete();

    })
    .then(()=>{

        alert("変更しました");

        loadCourses();

    });

}
// 表示文字の安全処理
function escapeAdminText(value){

    return String(value == null ? "" : value)
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/'/g,"&#39;");

}


// 料理・主要食材一覧
function renderDishList(){

    const list =
        document.getElementById("dishList");

    let html = "";

    currentDishes.forEach(function(dish,index){

        html += `
        <div class="dishCard"
            ondragover="event.preventDefault()"
            ondrop="dropDish(${index})">

            <div class="dishHeader">

                <span draggable="true"
                    ondragstart="dragStart(${index})"
                    style="cursor:move;padding:5px;">
                    ☰
                </span>

                <input
                    type="text"
                    value="${escapeAdminText(dish)}"
                    oninput="changeDish(${index},this.value)">

                <button
                    type="button"
                    onclick="deleteDish(${index})">
                    削除
                </button>

            </div>

            <div class="ingredientTitle">
                主要食材（1人分）
            </div>
        `;

        const items =
            currentIngredients[index] || [];

        items.forEach(function(item,i){

            html += `
            <div class="ingredientRow">

                <input
                    class="ingredientName"
                    type="text"
                    placeholder="食材名"
                    value="${escapeAdminText(item.name)}"
                    oninput="changeIngredient(
                        ${index},${i},'name',this.value
                    )">

                <input
                    type="number"
                    min="0.01"
                    step="any"
                    placeholder="数量"
                    value="${escapeAdminText(item.quantity)}"
                    oninput="changeIngredient(
                        ${index},${i},'quantity',this.value
                    )">

                <input
                    type="text"
                    placeholder="単位"
                    value="${escapeAdminText(item.unit)}"
                    oninput="changeIngredient(
                        ${index},${i},'unit',this.value
                    )">

                <button
                    type="button"
                    onclick="deleteIngredient(${index},${i})">
                    削除
                </button>

            </div>
            `;

        });

        html += `
            <button
                type="button"
                class="ingredientAdd"
                onclick="addIngredient(${index})">

                ＋ 食材追加

            </button>

        </div>
        `;

    });

    list.innerHTML = html;

}


// 料理名変更
function changeDish(index,value){

    currentDishes[index] = value;

}


// 料理追加
function addDish(){

    currentDishes.push("新しい料理");

    currentIngredients.push([]);

    renderDishList();

}


// 料理削除
function deleteDish(index){

    if(!confirm("料理を削除しますか？")) return;

    currentDishes.splice(index,1);

    currentIngredients.splice(index,1);

    renderDishList();

}


// 食材追加
function addIngredient(index){

    if(!currentIngredients[index]){

        currentIngredients[index] = [];

    }

    currentIngredients[index].push({

        name: "",
        quantity: 1,
        unit: ""

    });

    renderDishList();

}


// 食材変更
function changeIngredient(index,i,field,value){

    currentIngredients[index][i][field] =
        field === "quantity"
        ? Number(value)
        : value;

}


// 食材削除
function deleteIngredient(index,i){

    currentIngredients[index].splice(i,1);

    renderDishList();

}


// 料理の並べ替え
let dragIndex = null;

function dragStart(index){

    dragIndex = index;

}

function dropDish(dropIndex){

    if(dragIndex === null) return;

    const dish =
        currentDishes.splice(dragIndex,1)[0];

    const ingredients =
        currentIngredients.splice(dragIndex,1)[0];

    currentDishes.splice(dropIndex,0,dish);

    currentIngredients.splice(
        dropIndex,0,ingredients || []
    );

    dragIndex = null;

    renderDishList();

}


window.dragStart = dragStart;
window.dropDish = dropDish;

window.addDish = addDish;
window.deleteDish = deleteDish;
window.changeDish = changeDish;

window.addIngredient = addIngredient;
window.changeIngredient = changeIngredient;
window.deleteIngredient = deleteIngredient;
