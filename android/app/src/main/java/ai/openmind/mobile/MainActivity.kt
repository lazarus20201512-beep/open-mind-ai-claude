package ai.openmind.mobile

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private val Bg = Color(0xFF090B10)
private val Panel = Color(0xFF121622)
private val Purple = Color(0xFFB8ADFF)
private val White = Color(0xFFEFF1FA)
private val Muted = Color(0xFF8993A5)

data class ChatMessage(val role: String, val content: String)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("open_mind", MODE_PRIVATE)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                background = Bg, surface = Panel, primary = Purple,
                onBackground = White, onSurface = White
            )) {
                OpenMindApp(
                    initialUrl = prefs.getString("server_url", "http://10.0.2.2:8000") ?: "http://10.0.2.2:8000",
                    saveUrl = { prefs.edit().putString("server_url", it).apply() }
                )
            }
        }
    }
}

@Composable
fun OpenMindApp(initialUrl: String, saveUrl: (String) -> Unit) {
    var serverUrl by remember { mutableStateOf(initialUrl.trimEnd('/')) }
    var input by remember { mutableStateOf("") }
    var messages by remember { mutableStateOf(listOf<ChatMessage>()) }
    var conversationId by remember { mutableStateOf("") }
    var model by remember { mutableStateOf("") }
    var models by remember { mutableStateOf(listOf<String>()) }
    var status by remember { mutableStateOf("Connecting…") }
    var busy by remember { mutableStateOf(false) }
    var showSettings by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    suspend fun request(path: String, method: String = "GET", body: JSONObject? = null): JSONObject =
        withContext(Dispatchers.IO) {
            val conn = (URL(serverUrl.trimEnd('/') + path).openConnection() as HttpURLConnection)
            try {
                conn.requestMethod = method
                conn.connectTimeout = 12000
                conn.readTimeout = 90000
                conn.setRequestProperty("Content-Type", "application/json")
                if (body != null) {
                    conn.doOutput = true
                    conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val raw = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
                if (code !in 200..299) {
                    val detail = try { JSONObject(raw).optString("detail", "HTTP $code") } catch (_: Exception) { "HTTP $code" }
                    throw IllegalStateException(detail)
                }
                JSONObject(raw)
            } finally { conn.disconnect() }
        }

    fun connect() {
        scope.launch {
            status = "Connecting…"
            try {
                request("/api/health")
                val info = request("/api/providers")
                val arr = info.optJSONArray("models") ?: JSONArray()
                models = (0 until arr.length()).map { arr.getString(it) }
                if (model.isBlank() && models.isNotEmpty()) model = models.first()
                status = if (info.optBoolean("configured")) "Connected" else "Server online · AI not configured"
            } catch (e: Exception) { status = "Offline · ${e.message ?: "connection error"}" }
        }
    }

    fun newChat() {
        scope.launch {
            try {
                val data = request("/api/conversations", "POST", JSONObject())
                conversationId = data.getString("id")
                messages = emptyList()
            } catch (e: Exception) { status = "Could not create chat: ${e.message}" }
        }
    }

    fun send() {
        val text = input.trim()
        if (text.isEmpty() || busy) return
        scope.launch {
            busy = true
            input = ""
            messages = messages + ChatMessage("user", text)
            try {
                if (conversationId.isBlank()) {
                    val created = request("/api/conversations", "POST", JSONObject())
                    conversationId = created.getString("id")
                }
                val array = JSONArray()
                (messages).forEach { msg ->
                    array.put(JSONObject().put("role", msg.role).put("content", msg.content))
                }
                val body = JSONObject()
                    .put("conversation_id", conversationId)
                    .put("messages", array)
                if (model.isNotBlank()) body.put("model", model)
                val result = request("/api/chat", "POST", body)
                messages = messages + ChatMessage("assistant", result.optString("reply", "No response"))
                status = "Connected · ${result.optString("model", model)}"
            } catch (e: Exception) {
                messages = messages + ChatMessage("assistant", "Connection error: ${e.message ?: "Unknown error"}. Check server address and AI provider settings.")
            } finally { busy = false }
        }
    }

    LaunchedEffect(serverUrl) { connect() }

    Column(Modifier.fillMaxSize().background(Bg).statusBarsPadding().navigationBarsPadding()) {
        Row(
            Modifier.fillMaxWidth().background(Panel).padding(horizontal = 18.dp, vertical = 15.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                Text("◎ OPEN MIND", color = White, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                Text(status, color = Muted, fontSize = 10.sp)
            }
            IconButton(onClick = { newChat() }) { Icon(Icons.Default.Add, "New chat", tint = Purple) }
            IconButton(onClick = { showSettings = true }) { Icon(Icons.Default.Settings, "Settings", tint = White) }
        }
        if (models.isNotEmpty()) {
            var expanded by remember { mutableStateOf(false) }
            Box(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                OutlinedButton(onClick = { expanded = true }) {
                    Text("Model: ${model.ifBlank { models.first() }}", color = Purple, fontSize = 12.sp)
                }
                DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                    models.forEach { item -> DropdownMenuItem(text = { Text(item) }, onClick = { model = item; expanded = false }) }
                }
            }
        }
        if (messages.isEmpty()) {
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(25.dp)) {
                    Text("✧", color = Purple, fontSize = 48.sp)
                    Spacer(Modifier.height(14.dp))
                    Text("Think beyond limits.", color = White, fontSize = 23.sp, fontWeight = FontWeight.SemiBold)
                    Text("Your AI workspace, wherever you go.", color = Muted, fontSize = 12.sp)
                }
            }
        } else {
            LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp), contentPadding = PaddingValues(vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                itemsIndexed(messages) { _, msg ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (msg.role == "user") Arrangement.End else Arrangement.Start) {
                        Column(
                            Modifier.widthIn(max = 310.dp).background(if (msg.role == "user") Color(0xFF292440) else Panel, RoundedCornerShape(15.dp)).padding(13.dp)
                        ) {
                            Text(if (msg.role == "user") "YOU" else "OPEN MIND", color = Purple, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.4.sp)
                            Spacer(Modifier.height(6.dp))
                            Text(msg.content, color = White, fontSize = 14.sp, lineHeight = 21.sp)
                        }
                    }
                }
                if (busy) item { Text("OPEN MIND is thinking…", color = Muted, fontSize = 12.sp) }
            }
        }
        Row(
            Modifier.fillMaxWidth().background(Panel).padding(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            BasicTextField(
                value = input, onValueChange = { input = it },
                modifier = Modifier.weight(1f).padding(horizontal = 10.dp, vertical = 12.dp),
                textStyle = androidx.compose.ui.text.TextStyle(color = White, fontSize = 14.sp),
                decorationBox = { inner ->
                    Box {
                        if (input.isEmpty()) Text("Message OPEN MIND AI…", color = Muted, fontSize = 14.sp)
                        inner()
                    }
                }
            )
            IconButton(onClick = { send() }, enabled = input.isNotBlank() && !busy) {
                Icon(Icons.Default.Send, "Send", tint = if (input.isNotBlank() && !busy) Purple else Muted)
            }
        }
        Text("AI can make mistakes. Verify important information.", color = Muted, fontSize = 9.sp, modifier = Modifier.align(Alignment.CenterHorizontally).padding(bottom = 5.dp))
    }

    if (showSettings) {
        var edited by remember { mutableStateOf(serverUrl) }
        AlertDialog(
            onDismissRequest = { showSettings = false },
            title = { Text("Connection settings") },
            text = {
                Column {
                    Text("Backend server URL", fontSize = 12.sp)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(value = edited, onValueChange = { edited = it }, singleLine = true, placeholder = { Text("http://192.168.1.10:8000") })
                    Spacer(Modifier.height(6.dp))
                    Text("Use your computer/server LAN IP when connecting from a physical phone. 10.0.2.2 is for the Android emulator.", color = Muted, fontSize = 11.sp)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    serverUrl = edited.trim().trimEnd('/')
                    saveUrl(serverUrl)
                    showSettings = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showSettings = false }) { Text("Cancel") } }
        )
    }
}
