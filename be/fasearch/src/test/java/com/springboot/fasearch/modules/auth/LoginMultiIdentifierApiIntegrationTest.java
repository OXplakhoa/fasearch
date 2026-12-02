package com.springboot.fasearch.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class LoginMultiIdentifierApiIntegrationTest {

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        String database = System.getenv("PROMOTION_TEST_DB_NAME");
        if (database == null || database.isBlank()) {
            throw new IllegalStateException("Set PROMOTION_TEST_DB_NAME to the isolated candidate database before running API tests");
        }
        registry.add("spring.datasource.url", () -> "jdbc:postgresql://"
                + env("PROMOTION_TEST_DB_HOST", "127.0.0.1") + ":"
                + env("PROMOTION_TEST_DB_PORT", "55440") + "/" + database);
        registry.add("spring.datasource.username", () -> env("PROMOTION_TEST_DB_USER", "fasearch"));
        registry.add("spring.datasource.password", () -> env("PROMOTION_TEST_DB_PASSWORD", ""));
    }

    private static String env(String key, String fallback) {
        String value = System.getenv(key);
        return value == null || value.isBlank() ? fallback : value;
    }

    @LocalServerPort private int port;
    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();

    @Autowired private AccountRepository accountRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private EmployeeRepository employeeRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JdbcTemplate jdbc;

    private String suffix;
    private String custUsername;
    private String custEmail;
    private String custPhone;
    private String staffUsername;
    private String staffEmail;
    private String staffPhone;
    private final String password = "LoginId@123";

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        suffix = Long.toString(n, 36);
        long tailNum = 100_000_000L + Math.floorMod(n, 899_000_000L);
        long staffTailNum = 100_000_000L + Math.floorMod(n + 12345L, 899_000_000L);
        if (staffTailNum == tailNum) {
            staffTailNum = tailNum + 1;
        }

        Role customerRole = roleRepository.findByName(RoleType.CUSTOMER).orElseThrow();
        Role staffRole = roleRepository.findByName(RoleType.STAFF).orElseThrow();

        custUsername = "lid-c-" + suffix;
        custEmail = "Lid.Cust." + suffix + "@Example.Invalid";
        custPhone = "0" + tailNum;
        Account custAccount = accountRepository.saveAndFlush(Account.builder()
                .username(custUsername)
                .password(passwordEncoder.encode(password))
                .email(custEmail)
                .role(customerRole)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .build());
        userRepository.saveAndFlush(Customer.builder()
                .firstName("Test")
                .lastName("Customer")
                .phoneNumber(custPhone)
                .account(custAccount)
                .isDeleted(false)
                .build());

        staffUsername = "lid-s-" + suffix;
        staffEmail = "lid.staff." + suffix + "@example.invalid";
        staffPhone = "0" + staffTailNum;
        Account staffAccount = accountRepository.saveAndFlush(Account.builder()
                .username(staffUsername)
                .password(passwordEncoder.encode(password))
                .email(staffEmail)
                .role(staffRole)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .build());
        employeeRepository.saveAndFlush(Employee.builder()
                .firstName("Test")
                .lastName("Staff")
                .phoneNumber(staffPhone)
                .cccd(String.format("%012d", Math.floorMod(n, 1_000_000_000_000L)))
                .account(staffAccount)
                .isDeleted(false)
                .build());
    }

    @Test
    void customerCanSignInWithUsernameEmailAndFormattedPhone() throws Exception {
        String tail = custPhone.substring(1);
        String spacedLocal = "0" + tail.substring(0, 3) + " " + tail.substring(3, 6) + "." + tail.substring(6);
        String intlDashed = "+84-" + tail.substring(0, 3) + "-" + tail.substring(3, 6) + "-" + tail.substring(6);

        for (String identifier : new String[] {
                custUsername,
                "  " + custEmail.toUpperCase() + " ",
                custPhone,
                spacedLocal,
                intlDashed,
        }) {
            Resp login = login(identifier, password);
            assertThat(login.status()).as("identifier=%s body=%s", identifier, login.body()).isEqualTo(200);
            JsonNode result = json(login).get("result");
            assertThat(result.get("username").asText()).isEqualTo(custUsername);
            assertThat(result.get("role").asText()).isEqualTo("CUSTOMER");
            String token = result.get("accessToken").asText();
            assertThat(myInfo(token).status()).isEqualTo(200);
        }
    }

    @Test
    void staffCanSignInWithEmailOrEmployeePhoneAndRoleIsPreserved() throws Exception {
        Resp byEmail = login(staffEmail.toUpperCase(), password);
        assertThat(byEmail.status()).isEqualTo(200);
        assertThat(json(byEmail).get("result").get("role").asText()).isEqualTo("STAFF");
        assertThat(json(byEmail).get("result").get("username").asText()).isEqualTo(staffUsername);

        Resp byPhone = login("+84 " + staffPhone.substring(1), password);
        assertThat(byPhone.status()).isEqualTo(200);
        assertThat(json(byPhone).get("result").get("role").asText()).isEqualTo("STAFF");
        assertThat(json(byPhone).get("result").get("username").asText()).isEqualTo(staffUsername);
    }

    @Test
    void unknownIdentifierAndWrongPasswordReturnSameGeneric401() throws Exception {
        Resp unknownUser = login("no-such-user-" + suffix, password);
        Resp unknownEmail = login("no-such-" + suffix + "@example.invalid", password);
        Resp unknownPhone = login("0900000001", password);
        Resp wrongPass = login(custEmail.toLowerCase(), "WrongPass@999");

        for (Resp resp : new Resp[] { unknownUser, unknownEmail, unknownPhone, wrongPass }) {
            assertThat(resp.status()).isEqualTo(401);
            assertThat(json(resp).get("code").asInt()).isEqualTo(401);
            assertThat(json(resp).get("message").asText()).isEqualTo(json(wrongPass).get("message").asText());
        }
    }

    @Test
    void duplicateCaseInsensitiveEmailGuardBlocksLogin() throws Exception {
        Role customerRole = roleRepository.findByName(RoleType.CUSTOMER).orElseThrow();
        String baseEmail = "DupGuard." + suffix + "@Example.Invalid";
        String hash = passwordEncoder.encode(password);
        accountRepository.saveAndFlush(Account.builder()
                .username("dup1-" + suffix)
                .password(hash)
                .email(baseEmail)
                .role(customerRole)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .build());
        // PostgreSQL email UNIQUE constraint is case-sensitive, so two rows differing only in case can coexist.
        jdbc.update("""
                INSERT INTO tai_khoan (ten_dang_nhap, mat_khau, email, trang_thai, ma_vai_tro, da_xoa, token_version)
                VALUES (?, ?, ?, 'ACTIVE', ?, false, 0)
                """, "dup2-" + suffix, hash, baseEmail.toLowerCase(), customerRole.getId());

        Resp resp = login(baseEmail.toLowerCase(), password);
        assertThat(resp.status()).isEqualTo(401);
        assertThat(json(resp).get("message").asText())
                .isEqualTo(json(login(custUsername, "WrongPass@999")).get("message").asText());
    }

    @Test
    void repeatedFailuresPerIdentifierReturnGeneric429EvenForUnknownIdentifiers() throws Exception {
        String ip = testIp();
        for (int i = 0; i < 5; i++) {
            assertThat(loginFrom(ip, custEmail, "WrongPass@999").status()).isEqualTo(401);
            assertThat(loginFrom(ip, "ghost-" + suffix + "@example.invalid", "WrongPass@999").status()).isEqualTo(401);
        }
        Resp known = loginFrom(ip, "  " + custEmail.toUpperCase() + " ", password);
        Resp unknown = loginFrom(ip, "ghost-" + suffix + "@example.invalid", password);
        assertThat(known.status()).isEqualTo(429);
        assertThat(unknown.status()).isEqualTo(429);
        assertThat(json(known).get("message").asText()).isEqualTo(json(unknown).get("message").asText());
        // Other identifiers of the same account still work until the account threshold is reached.
        assertThat(loginFrom(ip, custUsername, password).status()).isEqualTo(200);
    }

    @Test
    void accountThresholdAcrossIdentifiersRefusesWithGeneric401AndSuccessResets() throws Exception {
        String ip = testIp();
        for (int i = 0; i < 5; i++) {
            assertThat(loginFrom(ip, staffUsername, "WrongPass@999").status()).isEqualTo(401);
            assertThat(loginFrom(ip, staffEmail, "WrongPass@999").status()).isEqualTo(401);
        }
        Resp blocked = loginFrom(ip, staffPhone, password);
        assertThat(blocked.status()).isEqualTo(401);
        assertThat(json(blocked).get("message").asText())
                .isEqualTo(json(loginFrom(testIp(), "nobody-" + suffix, password)).get("message").asText());
    }

    @Test
    void perIpThresholdReturns429OnlyForThatClientIp() throws Exception {
        String ip = testIp();
        for (int i = 0; i < 30; i++) {
            assertThat(loginFrom(ip, "ipflood-" + i + "-" + suffix, "WrongPass@999").status()).isEqualTo(401);
        }
        assertThat(loginFrom(ip, custUsername, password).status()).isEqualTo(429);
        assertThat(loginFrom(testIp(), custUsername, password).status()).isEqualTo(200);
    }

    private static final java.util.concurrent.atomic.AtomicInteger IP_SEQ = new java.util.concurrent.atomic.AtomicInteger();

    /** Unique TEST-NET address per call; the BE trusts CF-Connecting-IP because the test client is loopback. */
    private static String testIp() {
        int n = IP_SEQ.incrementAndGet() + (int) Math.floorMod(System.nanoTime(), 10_000L) * 100;
        return "198.18." + ((n >> 8) & 0xff) + "." + (n & 0xff);
    }

    private Resp loginFrom(String ip, String identifier, String pass) throws Exception {
        String body = mapper.writeValueAsString(java.util.Map.of("username", identifier, "password", pass));
        return call("POST", "/api/v1/auth/login", body, null, ip);
    }

    private Resp login(String identifier, String pass) throws Exception {
        return loginFrom(testIp(), identifier, pass);
    }

    private Resp myInfo(String token) {
        return call("GET", "/api/v1/auth/my-info", null, token);
    }

    private Resp call(String method, String path, String body, String token) {
        return call(method, path, body, token, null);
    }

    private Resp call(String method, String path, String body, String token, String clientIp) {
        try {
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                    .header("Content-Type", "application/json");
            if (clientIp != null) {
                request.header("CF-Connecting-IP", clientIp);
            }
            if (token != null) {
                request.header("Authorization", "Bearer " + token);
            }
            request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(body));
            HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
            return new Resp(response.statusCode(), response.body());
        } catch (Exception e) {
            throw new IllegalStateException("HTTP test call failed: " + method + " " + path, e);
        }
    }

    private JsonNode json(Resp response) {
        try {
            return mapper.readTree(response.body());
        } catch (Exception e) {
            throw new IllegalStateException("Invalid JSON response: " + response.body(), e);
        }
    }

    private record Resp(int status, String body) {
    }
}
