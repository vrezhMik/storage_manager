package am.flexit.terminal;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.spec.SecretKeySpec;

/**
 * The network protocol of a physical cash register (ՀԴՄ), SRC spec v0.7.x.
 * One TCP connection per operation:
 *   request  = 12-byte header (D5 80 D4 B4 D5 84 = "ՀԴՄ", version 00 05,
 *              operation, 00, payload length big-endian) + payload;
 *   response = 11-byte header (protocol version 2, software version 3,
 *              code 2, payload length 2, reserved 2) + payload.
 * Payloads are JSON encrypted with 3DES-ECB-PKCS7. Operations 1 and 2 use the
 * key SHA-256(password)[0..24]; the others use the session key that the login
 * (operation 2) returns as Base64 in "key".
 * No Android classes here, so it can be tested on a computer.
 */
public final class HdmClient {

    public static final int OP_OPERATORS_AND_DEPS = 1;
    public static final int OP_LOGIN = 2;
    public static final int OP_LOGOUT = 3;
    public static final int OP_PRINT_RECEIPT = 4;
    public static final int OP_PRINT_LAST_COPY = 5;
    public static final int OP_PRINT_RETURN = 6;
    public static final int OP_FISCAL_REPORT = 9;

    public static final int CODE_OK = 200;

    private static final byte[] MAGIC = {(byte) 0xD5, (byte) 0x80, (byte) 0xD4, (byte) 0xB4, (byte) 0xD5, (byte) 0x84};
    private static final byte[] VERSION = {0x00, 0x05};

    /** An answer of the register: its code and the decrypted JSON (may be empty). */
    public static final class Answer {
        public final int code;
        public final String json;

        Answer(int code, String json) {
            this.code = code;
            this.json = json;
        }
    }

    private final String host;
    private final int port;
    private final int timeoutMs;

    public HdmClient(String host, int port, int timeoutMs) {
        this.host = host;
        this.port = port;
        this.timeoutMs = timeoutMs;
    }

    public static byte[] passwordKey(String password) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(password.getBytes(StandardCharsets.UTF_8));
        return Arrays.copyOf(digest, 24);
    }

    public static byte[] encrypt(byte[] key, byte[] plain) throws Exception {
        Cipher c = Cipher.getInstance("DESede/ECB/PKCS5Padding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "DESede"));
        return c.doFinal(plain);
    }

    public static byte[] decrypt(byte[] key, byte[] data) throws Exception {
        Cipher c = Cipher.getInstance("DESede/ECB/PKCS5Padding");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "DESede"));
        return c.doFinal(data);
    }

    /** Sends one operation with its JSON body and returns the register's answer. */
    public Answer call(int operation, byte[] key, String json) throws Exception {
        byte[] payload = encrypt(key, json.getBytes(StandardCharsets.UTF_8));
        if (payload.length > 0xFFFF) {
            throw new IOException("Request too large");
        }
        ByteArrayOutputStream req = new ByteArrayOutputStream();
        req.write(MAGIC);
        req.write(VERSION);
        req.write(operation);
        req.write(0);
        req.write((payload.length >> 8) & 0xFF);
        req.write(payload.length & 0xFF);
        req.write(payload);

        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), Math.min(timeoutMs, 8000));
            socket.setSoTimeout(timeoutMs);
            OutputStream out = socket.getOutputStream();
            out.write(req.toByteArray());
            out.flush();

            DataInputStream in = new DataInputStream(socket.getInputStream());
            byte[] header = new byte[11];
            in.readFully(header);
            int code = ((header[5] & 0xFF) << 8) | (header[6] & 0xFF);
            int length = ((header[7] & 0xFF) << 8) | (header[8] & 0xFF);
            byte[] body = new byte[length];
            in.readFully(body);

            String text = "";
            if (length > 0) {
                try {
                    text = new String(decrypt(key, body), StandardCharsets.UTF_8);
                } catch (Exception notEncrypted) {
                    // Some error answers come as plain text.
                    text = new String(body, StandardCharsets.UTF_8);
                }
            }
            return new Answer(code, text);
        }
    }
}
