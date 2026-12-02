package com.springboot.fasearch.modules.search.ratelimit;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import com.springboot.fasearch.exception.GlobalExceptionHandler;
import com.springboot.fasearch.modules.search.controller.SearchController;
import com.springboot.fasearch.modules.search.dto.response.AiSearchRes;
import com.springboot.fasearch.modules.search.service.interfaces.SearchService;

class GuestSearchLimitWebTest {

    private MockMvc mvc(GuestSearchLimiter limiter) {
        SearchService service = mock(SearchService.class);
        when(service.searchByText(any())).thenReturn(new AiSearchRes());
        when(service.searchByImage(any(), any())).thenReturn(new AiSearchRes());
        return MockMvcBuilders.standaloneSetup(new SearchController(service, limiter))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void textAndImageShareOneCounterThen429WithRetryAfterAndCode() throws Exception {
        MockMvc mvc = mvc(new GuestSearchLimiter(2, 30, System::currentTimeMillis));
        mvc.perform(post("/api/v1/search/text").contentType(MediaType.APPLICATION_JSON)
                .content("{\"query\":\"ao khoac\",\"limit\":12}")).andExpect(status().isOk());
        mvc.perform(multipart("/api/v1/search/image").file(new MockMultipartFile("file", "a.png", "image/png", new byte[] {1})))
                .andExpect(status().isOk());
        mvc.perform(post("/api/v1/search/text").contentType(MediaType.APPLICATION_JSON)
                .content("{\"query\":\"ao khoac\",\"limit\":12}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.code").value(4501))
                .andExpect(jsonPath("$.success").value(false));
        mvc.perform(multipart("/api/v1/search/image").file(new MockMultipartFile("file", "a.png", "image/png", new byte[] {1})))
                .andExpect(status().isTooManyRequests());
    }
}
