package az.medassist.core;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** Runs requests at the same moment on their own threads, for race tests. */
final class Together {

    private Together() {}

    /** The HTTP statuses, sorted. */
    static List<Integer> statuses(List<Callable<Integer>> calls) throws Exception {
        CyclicBarrier start = new CyclicBarrier(calls.size());
        try (ExecutorService pool = Executors.newFixedThreadPool(calls.size())) {
            List<Future<Integer>> running = new ArrayList<>();
            for (Callable<Integer> c : calls) running.add(pool.submit(() -> { start.await(); return c.call(); }));
            List<Integer> out = new ArrayList<>();
            for (Future<Integer> f : running) out.add(f.get());
            return out.stream().sorted().toList();
        }
    }
}
